#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
vigia.py — ponte entre o botão "Atualizar triagem" do portal e o PC.

O Agendador de Tarefas do Windows roda este arquivo a cada 2 minutos (instalar_vigia.bat).
A cada execução ele:
  1. avisa o banco que o PC está ligado (tabela triagem_vigia);
  2. se não houve triagem hoje e já passou da hora do parâmetro Triagem_HoraAuto (seg–sex),
     cria o pedido diário;
  3. se há pedido pendente (do portal ou da agenda), roda triagem_us.py, mandando o progresso
     para o portal, e grava no fim o status (ok/erro) e o final do log;
  4. sem pedido, sai em 1–2 segundos.

Uso manual:
    python vigia.py            # uma passada (o que o Agendador faz)
    python vigia.py --status   # mostra o último pedido e sai
"""
import argparse
import datetime as dt
import os
import socket
import subprocess
import sys
import threading
import time
from collections import deque

VERSAO = "1"
AQUI = os.path.dirname(os.path.abspath(__file__))
SAIDA = os.path.join(AQUI, "saida")
MODOS = {  # só estes argumentos podem ser pedidos pelo portal
    "completa": [],
    "rapida": ["--max", "100"],
    "sem_opcoes": ["--skip-opcoes"],
}
TRAVADO_MIN = 15  # pedido "rodando" sem sinal há mais que isso = PC desligou no meio


def log(msg):
    linha = time.strftime("%Y-%m-%d %H:%M:%S ") + msg
    print(linha, flush=True)
    try:
        os.makedirs(SAIDA, exist_ok=True)
        with open(os.path.join(SAIDA, "vigia.log"), "a", encoding="utf-8") as fh:
            fh.write(linha + "\n")
    except OSError:
        pass


def carrega_env():
    try:
        from dotenv import load_dotenv
        load_dotenv(os.path.join(AQUI, ".env"))
    except ImportError:
        pass
    return os.environ.get("DATABASE_URL")


def sql(url, q, args=(), fetch=False):
    """Conexão curta para cada comando: a triagem pode levar horas e a conexão ociosa cai."""
    import psycopg
    with psycopg.connect(url, autocommit=True, prepare_threshold=None, connect_timeout=20) as c:
        with c.cursor() as cur:
            cur.execute(q, args)
            return cur.fetchall() if fetch else None


def sql_seguro(url, q, args=()):
    try:
        sql(url, q, args)
    except Exception as e:  # rede caiu: tenta de novo no próximo sinal
        log(f"aviso: falha ao atualizar o banco ({e.__class__.__name__}: {str(e)[:120]})")


def tem_tabela(url):
    r = sql(url, "select to_regclass('public.triagem_pedidos') is not null", fetch=True)
    return bool(r and r[0][0])


def pedido_agenda(url):
    """Cria o pedido diário se: seg–sex, já passou de Triagem_HoraAuto, e hoje ainda não teve triagem nem pedido."""
    agora = dt.datetime.now()
    r = sql(url, "select value from public.params where key = 'Triagem_HoraAuto'", fetch=True)
    hora = int(float(r[0][0])) if r else 0
    if hora <= 0 or agora.weekday() >= 5 or agora.hour < hora:
        return
    desde = agora.replace(hour=hora, minute=0, second=0, microsecond=0).astimezone()
    ja = sql(url,
             "select (select count(*) from public.scan_runs where executed_at >= %s)"
             " + (select count(*) from public.triagem_pedidos where pedido_em >= %s and status <> 'cancelado')"
             " + (select count(*) from public.triagem_pedidos where origem = 'agenda' and pedido_em >= %s)",
             (desde, desde, desde), fetch=True)[0][0]
    if ja:
        return
    try:
        sql(url, "insert into public.triagem_pedidos (origem, modo) values ('agenda', 'completa')")
        log(f"pedido diário criado (Triagem_HoraAuto = {hora}h)")
    except Exception:
        pass  # já existe pedido aberto


def pega_pedido(url, maquina):
    # pedido largado por um PC que desligou no meio da triagem
    sql(url,
        "update public.triagem_pedidos set status = 'erro', terminado_em = now(),"
        " log_final = coalesce(log_final, '') || 'Interrompido: o PC parou de dar sinal (desligou ou hibernou).'"
        " where status in ('rodando', 'cancelar') and coalesce(atualizado_em, iniciado_em, pedido_em)"
        "       < now() - make_interval(mins => %s)", (TRAVADO_MIN,))
    r = sql(url,
            "update public.triagem_pedidos set status = 'rodando', iniciado_em = now(), atualizado_em = now(),"
            " maquina = %s, progresso = 'iniciando…'"
            " where id = (select id from public.triagem_pedidos where status = 'pendente'"
            "             and not exists (select 1 from public.triagem_pedidos where status in ('rodando', 'cancelar'))"
            "             order by pedido_em limit 1 for update skip locked)"
            " returning id, modo, origem", (maquina,), fetch=True)
    return r[0] if r else None


def roda(url, pid, modo):
    args = MODOS.get(modo, [])
    py = sys.executable
    if py.lower().endswith("pythonw.exe"):  # Agendador usa pythonw (sem janela); a triagem roda no python normal
        alt = py[:-len("pythonw.exe")] + "python.exe"
        py = alt if os.path.exists(alt) else py
    cmd = [py, "-u", os.path.join(AQUI, "triagem_us.py")] + args
    os.makedirs(SAIDA, exist_ok=True)
    arq = os.path.join(SAIDA, f"triagem_{dt.datetime.now():%Y-%m-%d_%H%M}.log")
    log(f"pedido {pid}: rodando {' '.join(cmd[2:])} (log em {arq})")
    env = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONUNBUFFERED="1")
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    p = subprocess.Popen(cmd, cwd=AQUI, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env,
                         text=True, encoding="utf-8", errors="replace", creationflags=flags)
    ultimas = deque(maxlen=40)
    estado = {"fim": False, "cancelado": False}

    def sinal():  # a cada 30 s: progresso + checa se o portal pediu para cancelar
        while not estado["fim"]:
            prog = (ultimas[-1] if ultimas else "iniciando…")[:300]
            try:
                r = sql(url, "update public.triagem_pedidos set atualizado_em = now(), progresso = %s"
                             " where id = %s returning status", (prog, pid), fetch=True)
                sql(url, "insert into public.triagem_vigia (id, visto_em) values (1, now())"
                         " on conflict (id) do update set visto_em = now()")
                if r and r[0][0] == "cancelar" and not estado["cancelado"]:
                    estado["cancelado"] = True
                    log(f"pedido {pid}: cancelado pelo portal")
                    p.terminate()
            except Exception as e:
                log(f"aviso: sinal falhou ({e.__class__.__name__})")
            for _ in range(30):
                if estado["fim"]:
                    break
                time.sleep(1)

    th = threading.Thread(target=sinal, daemon=True)
    th.start()
    with open(arq, "w", encoding="utf-8") as fh:
        for linha in p.stdout:
            fh.write(linha)
            fh.flush()
            s = linha.rstrip()
            if s:
                ultimas.append(s)
    rc = p.wait()
    estado["fim"] = True
    th.join(timeout=5)

    status = "cancelado" if estado["cancelado"] else ("ok" if rc == 0 else "erro")
    fim = "\n".join(ultimas)
    if rc != 0 and not estado["cancelado"]:
        fim += f"\n(código de saída {rc}; log completo em {arq})"
    log(f"pedido {pid}: {status} (código {rc})")
    for _ in range(5):  # a rede pode ter caído no fim de uma triagem longa
        try:
            sql(url,
                "update public.triagem_pedidos set status = %s, terminado_em = now(), atualizado_em = now(),"
                " progresso = %s, log_final = %s,"
                " run_id = (select id from public.scan_runs where executed_at >= iniciado_em"
                "           order by executed_at desc limit 1)"
                " where id = %s", (status, (ultimas[-1] if ultimas else "")[:300], fim[-6000:], pid))
            break
        except Exception as e:
            log(f"aviso: não gravou o fim do pedido ({e.__class__.__name__}); tentando de novo")
            time.sleep(20)


def main():
    ap = argparse.ArgumentParser(description="Vigia do botão Atualizar triagem")
    ap.add_argument("--status", action="store_true", help="mostra o último pedido e sai")
    args = ap.parse_args()

    url = carrega_env()
    if not url:
        log("ERRO: DATABASE_URL ausente no .env")
        sys.exit(1)
    try:
        if not tem_tabela(url):
            log("ERRO: tabela triagem_pedidos não existe (aplicar a migração 008)")
            sys.exit(1)
        maquina = socket.gethostname()
        if args.status:
            for r in sql(url, "select id, origem, modo, status, pedido_em, terminado_em, progresso"
                              " from public.triagem_pedidos order by pedido_em desc limit 5", fetch=True):
                print(r)
            return
        sql(url, "insert into public.triagem_vigia (id, visto_em, maquina, versao) values (1, now(), %s, %s)"
                 " on conflict (id) do update set visto_em = now(), maquina = excluded.maquina,"
                 " versao = excluded.versao", (maquina, VERSAO))
        pedido_agenda(url)
        ped = pega_pedido(url, maquina)
    except Exception as e:
        log(f"ERRO ao falar com o banco: {e.__class__.__name__}: {str(e)[:200]}")
        sys.exit(1)
    if ped:
        pid, modo, origem = ped
        roda(url, pid, modo)


if __name__ == "__main__":
    main()
