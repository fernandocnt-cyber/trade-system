#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
triagem_us.py — rotina pós-mercado do Trade System (mercado americano).

Baixa o universo de ações listadas (Nasdaq/NYSE/AMEX), filtra por preço,
valor de mercado e liquidez, calcula as métricas do Trend Template, força
relativa (RS) e volatilidade, busca fundamentos e a cadeia de opções das
ações aprovadas e grava tudo no banco do portal (Supabase/Postgres).
As regras (TT 8/8, nota SEPA, liquidez de opções, candidatas) são aplicadas
por views no banco, com os parâmetros editáveis no portal.

Uso:
    python triagem_us.py                 # rotina completa
    python triagem_us.py --max 150       # teste com as 150 maiores por market cap
    python triagem_us.py --dry-run       # não grava no banco; salva CSVs em ./saida
    python triagem_us.py --demo          # dados sintéticos (sem internet)
    python triagem_us.py --skip-fund --skip-opcoes

Conexão: variável DATABASE_URL no arquivo .env (connection string do Supabase,
modo "Session pooler"). Nunca compartilhe esse arquivo.

Fontes: Nasdaq screener (universo, setor, market cap), Yahoo Finance via
yfinance (preços, datas de balanço, EPS e surpresas, estimativas quando
disponíveis), SEC EDGAR (receita e lucro trimestrais, 8+ trimestres; exige
SEC_USER_AGENT no .env — sem ele, só a DRE do Yahoo, ~5 trimestres) e
Nasdaq option chain (opções; fallback yfinance).
"""
import argparse
import datetime as dt
import math
import os
import random
import re
import sys
import time
import warnings

warnings.filterwarnings("ignore")

# ----------------------------------------------------------------------------
# Colunas internas (nomes de trabalho; mapeadas para as colunas do banco)
# ----------------------------------------------------------------------------
MAX_UNIVERSO = 8000

COLS_PRECOS = [
    "Ticker", "Nome", "Setor", "Industria", "MarketCap_M", "Data", "Fech",
    "MM50", "MM150", "MM200", "MM200_22d", "MM200_84d", "Max52s", "Min52s",
    "VolMed50", "VolHoje", "ADV_M", "Ret3m", "Ret6m", "Ret9m", "Ret12m",
    "RS_bruto", "RS_pct", "HV20", "ATR14_pct", "UpDownVol50",
    "Stoch_K", "Stoch_D", "Stoch_K_ant",
    "TT_script", "Fund_buscado", "Opc_buscado",
    "Mercado", "Tipo",  # 010: 'US' | 'BR' e 'acao' | 'etf'
    "Ret1s", "Ret1m",   # 015: retorno de 5 e 21 pregões (tela Temas)
]
COLS_FUND = [
    "Ticker", "UltBalanco", "ProxBalanco",
    "EPS_Q0", "EPS_Q1", "EPS_Q2", "EPS_Q3", "EPS_Q4", "EPS_Q5", "EPS_Q6", "EPS_Q7",
    "EPSg_Q0", "EPSg_Q1", "EPSg_Q2", "EPSg_Q3", "Turnaround",
    "Surpresa_Q0", "Surpresa_Q1",
    "Rec_Q0_M", "Rec_Q1_M", "Rec_Q4_M", "Rec_Q5_M", "Recg_Q0", "Recg_Q1",
    "MargBruta_Q0", "MargBruta_Q1", "MargBruta_Q4",
    "MargLiq_Q0", "MargLiq_Q1", "MargLiq_Q4",
    "EstRev_0y_30d", "EstRev_1y_30d", "PE_trailing", "Obs",
    # 006: séries mais longas para Código 33 (3 trimestres) e revisões
    "Recg_Q2", "Recg_Q3", "MargLiq_Q2", "MargLiq_Q5", "MargLiq_Q6",
    "EstRev_Up30", "EstRev_Dn30", "Trim_DRE", "Fonte_DRE",
]
COLS_OPC = [
    "Ticker", "Fonte", "Spot", "Vencimento", "DTE", "DTE_na_faixa",
    "ATM_strike", "ATM_bid", "ATM_ask", "ATM_mid", "ATM_spread_pct", "ATM_OI", "ATM_vol", "ATM_IV",
    "ITM_strike", "ITM_bid", "ITM_ask", "ITM_mid", "ITM_spread_pct", "ITM_OI", "ITM_vol", "ITM_IV",
    "ITM_delta", "ITM_gamma", "ITM_theta_dia",
    "OI_calls_venc", "Vol_calls_venc", "HV20", "IV_HV", "Obs",
]
COLS_HIST_IV = ["Data", "Ticker", "ATM_IV", "HV20", "Vencimento"]
COLS_MERC = ["Chave", "Valor"]

# Parâmetros: lidos da tabela params; estes padrões valem sem conexão
PARAM_DEFAULTS = {
    "PrecoMin": 10.0, "ADVMin_M": 20.0, "MCapMin_M": 300.0,
    "TT_MM200_DiasMin": 22, "TT_MM200_DiasPref": 84,
    "TT_AcimaMin52s": 0.30, "TT_AbaixoMax52s": 0.25,
    "RS_Min": 90, "RS_Alvo": 97, "RS_MinBusca": 80, "MaxBusca": 400,
    "Opt_DTEMin": 60, "Opt_DTEMax": 120, "Opt_DeltaAlvo": 0.70,
    "TaxaLivreRisco": 0.04,
    "Stoch_N": 8, "Stoch_SuavK": 3, "Stoch_SuavD": 3,
    "TT_C1": 1, "TT_C2": 1, "TT_C4": 1, "TT_C5": 1, "Opcoes_Usar": 0,
    # 010: B3 (valores em R$) e ETFs
    "PrecoMin_BR": 5.0, "ADVMin_BR_M": 20.0, "MCapMin_BR_M": 1000.0, "ETF_Incluir": 1,
    "BR_Tendencia": 1, "BR_AcimaMin52s": 0.15, "BR_AbaixoMax52s": 0.30, "BR_RSMin": 50,
}

INDICES = ["SPY", "QQQ", "IWM"]
# índices da B3: símbolo no Yahoo -> chave gravada em scan_runs.mercado
INDICES_BR = {"^BVSP": "IBOV", "BOVA11.SA": "BOVA11", "SMAL11.SA": "SMAL11"}

# ----------------------------------------------------------------------------
# Utilidades
# ----------------------------------------------------------------------------
def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def to_float(x):
    if x is None:
        return None
    if isinstance(x, (int, float)):
        if isinstance(x, float) and math.isnan(x):
            return None
        return float(x)
    s = str(x).strip().replace("$", "").replace(",", "").replace("%", "")
    if s in ("", "--", "N/A", "NA", "nan", "None"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def nz(x, nd=4):
    """Arredonda ou devolve None."""
    if x is None:
        return None
    try:
        if isinstance(x, float) and (math.isnan(x) or math.isinf(x)):
            return None
        return round(float(x), nd)
    except (TypeError, ValueError):
        return None


def read_params(conn):
    """Lê a tabela params do banco (sem conexão: usa os padrões)."""
    p = dict(PARAM_DEFAULTS)
    if conn is None:
        return p
    with conn.cursor() as cur:
        # public.p() já devolve o valor neutro quando o parâmetro está desligado no portal (migração 011)
        cur.execute("select key, public.p(key) from public.params")
        for k, v in cur.fetchall():
            p[k] = float(v)
    return p


# ----------------------------------------------------------------------------
# Black-Scholes (para delta/gama/theta e IV a partir do mid)
# ----------------------------------------------------------------------------
def _ncdf(x):
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _npdf(x):
    return math.exp(-0.5 * x * x) / math.sqrt(2.0 * math.pi)


def bs_call(S, K, T, r, sigma):
    if T <= 0 or sigma <= 0 or S <= 0 or K <= 0:
        return max(S - K, 0.0), 1.0 if S > K else 0.0, 0.0, 0.0
    d1 = (math.log(S / K) + (r + 0.5 * sigma ** 2) * T) / (sigma * math.sqrt(T))
    d2 = d1 - sigma * math.sqrt(T)
    price = S * _ncdf(d1) - K * math.exp(-r * T) * _ncdf(d2)
    delta = _ncdf(d1)
    gamma = _npdf(d1) / (S * sigma * math.sqrt(T))
    theta_ano = (-S * _npdf(d1) * sigma / (2 * math.sqrt(T))
                 - r * K * math.exp(-r * T) * _ncdf(d2))
    return price, delta, gamma, theta_ano / 365.0  # theta por dia (negativo)


def implied_vol_call(price, S, K, T, r):
    """IV por bisseção; None se o preço estiver fora dos limites de não-arbitragem."""
    if price is None or T <= 0 or S <= 0 or K <= 0:
        return None
    intrinsic = max(S - K * math.exp(-r * T), 0.0)
    if price <= intrinsic + 1e-6 or price >= S:
        return None
    lo, hi = 0.01, 5.0
    for _ in range(80):
        mid = 0.5 * (lo + hi)
        p = bs_call(S, K, T, r, mid)[0]
        if p > price:
            hi = mid
        else:
            lo = mid
        if hi - lo < 1e-5:
            break
    return 0.5 * (lo + hi)


# ----------------------------------------------------------------------------
# 1) Universo — Nasdaq screener
# ----------------------------------------------------------------------------
NASDAQ_SCREENER = ("https://api.nasdaq.com/api/screener/stocks"
                   "?tableonly=true&limit=10000&download=true")
HDR = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
       "Accept": "application/json, text/plain, */*",
       "Accept-Language": "en-US,en;q=0.9"}

EXCLUIR_NOME = re.compile(
    r"warrant|preferred|depositary|\bunits?\b|\brights?\b|\bnotes?\b|debenture|"
    r"trust preferred|acquisition corp|acquisition co\b|spac\b", re.I)


def fetch_universo_nasdaq(params, manual_csv=None):
    import requests
    import pandas as pd
    if manual_csv and os.path.exists(manual_csv):
        log(f"Universo lido de {manual_csv}")
        df = pd.read_csv(manual_csv)
    else:
        r = requests.get(NASDAQ_SCREENER, headers=HDR, timeout=90)
        r.raise_for_status()
        rows = r.json()["data"]["rows"]
        df = pd.DataFrame(rows)
        log(f"Nasdaq screener: {len(df)} símbolos")
    df["symbol"] = df["symbol"].astype(str).str.strip()
    df["price"] = df["lastsale"].map(to_float)
    df["mcap"] = df["marketCap"].map(to_float)
    df["vol"] = df["volume"].map(to_float)
    n0 = len(df)
    ok_sym = df["symbol"].str.match(r"^[A-Z]{1,5}$")
    ok_name = ~df["name"].fillna("").str.contains(EXCLUIR_NOME)
    df = df[ok_sym & ok_name].copy()
    df = df[(df["price"].fillna(0) >= float(params["PrecoMin"]))
            & (df["mcap"].fillna(0) >= float(params["MCapMin_M"]) * 1e6)]
    df = df.drop_duplicates("symbol").reset_index(drop=True)
    log(f"Após filtros de símbolo/preço/market cap: {len(df)} (de {n0})")
    df["mercado"], df["tipo"], df["ysym"] = "US", "acao", df["symbol"]
    return df[COLS_UNI]


COLS_UNI = ["symbol", "name", "sector", "industry", "mcap", "price", "vol", "mercado", "tipo", "ysym"]

# ETFs alavancados/inversos distorcem RS e Trend Template (A): ficam de fora
EXCLUIR_ETF = re.compile(
    r"\b[1-5](\.\d+)?x\b|leveraged|inverse|ultra|\bshort\b|\bbear\b|\bbull\b|daily|"
    r"volatility|vix|futures|covered call|option income|buywrite|premium income|"
    r"single.stock|yieldmax|\bdirexion\b|proshares ultra|"
    # renda fixa, caixa e estruturados não fazem tendência de ação (A)
    r"bond|treasury|t-bill|municipal|\bmuni\b|fixed income|aggregate|mortgage|floating rate|"
    r"money market|\bcash\b|duration|credit|high yield|\bclo\b|inflation.protected|tips\b|"
    r"buffer|defined outcome|outcome|protected|target date|hedged|enhanced income|"
    r"\b20[2-4]\d\b|"
    # renda fixa da B3 (nomes em português)
    r"ima-?b|irf-?m|idka|tesouro|selic|renda fixa|ipca|\bdi\b|cr[eé]dito|deb[eê]ntur|infla[cç][aã]o|prefixad", re.I)
# tickers de renda fixa da B3 que a brapi às vezes traz sem nome descritivo
RF_B3 = re.compile(r"^(B5P2|B5MB|IB5M|IMAB|IMBB|IRFM|FIXA|LFTS|LFTB|DEBB|NTNS|IDKA|TFLA|B5PT)11$")

# ETFs dos EUA mais líquidos: vão na frente no --max (o screener de ETFs não traz volume nem market cap)
ETF_PREF = ["SPY", "QQQ", "IWM", "DIA", "SMH", "XLK", "XLF", "XLE", "XLV", "XLI", "XLY", "XLP", "XLU", "XLB", "XLC",
            "XBI", "IBB", "KRE", "GDX", "ARKK", "SOXX", "IGV", "ITB", "XHB", "XME", "KWEB", "EEM", "EWZ", "FXI", "GLD"]

NASDAQ_ETF = "https://api.nasdaq.com/api/screener/etf?tableonly=true&limit=10000&download=true"


def fetch_etf_us(params):
    """ETFs listados nos EUA (Nasdaq screener de ETFs). Sem market cap: a liquidez (ADV) filtra depois."""
    import requests
    import pandas as pd
    r = requests.get(NASDAQ_ETF, headers=HDR, timeout=90)
    r.raise_for_status()
    d = r.json().get("data") or {}
    rows = d.get("rows") or (d.get("data") or {}).get("rows") or []
    df = pd.DataFrame(rows)
    log(f"Nasdaq ETFs: {len(df)} símbolos")
    if df.empty:
        return pd.DataFrame(columns=COLS_UNI)
    nome = "companyName" if "companyName" in df.columns else "name"
    preco = "lastSalePrice" if "lastSalePrice" in df.columns else "lastsale"
    df["symbol"] = df["symbol"].astype(str).str.strip()
    df["name"] = df[nome].fillna("").astype(str)
    df["price"] = df[preco].map(to_float)
    n0 = len(df)
    df = df[df["symbol"].str.match(r"^[A-Z]{1,5}$") & ~df["name"].str.contains(EXCLUIR_ETF)]
    df = df[df["price"].fillna(0) >= float(params["PrecoMin"])].drop_duplicates("symbol").copy()
    log(f"ETFs EUA após filtros (sem alavancados/inversos, preço): {len(df)} (de {n0})")
    df["sector"], df["industry"], df["mcap"], df["vol"] = "ETF", "", None, None
    df["mercado"], df["tipo"], df["ysym"] = "US", "etf", df["symbol"]
    # ordem: os mais líquidos conhecidos primeiro (só importa para o --max)
    df["_ord"] = [ETF_PREF.index(x) if x in ETF_PREF else len(ETF_PREF) for x in df["symbol"]]
    df = df.sort_values(["_ord", "symbol"], kind="stable")
    return df[COLS_UNI].reset_index(drop=True)


BRAPI_LIST = "https://brapi.dev/api/quote/list"
# ação B3: 4 letras + 3 (ON), 4 (PN), 5/6/7/8 (PNA/PNB...) ou 11 (unit); sem fracionário (F)
RE_B3 = re.compile(r"^[A-Z]{4}(3|4|5|6|7|8|11)$")


def fetch_universo_b3(params, incluir_etf=True, manual_csv=None):
    """Ações (e ETFs) da B3 pela lista pública da brapi.dev (sem token). Preços vêm do Yahoo (sufixo .SA).
    Valores em R$. Alternativa: scripts/universo_b3.csv com colunas symbol,name,sector,type,market_cap,close."""
    import requests
    import pandas as pd
    if manual_csv and os.path.exists(manual_csv):
        log(f"Universo B3 lido de {manual_csv}")
        df = pd.read_csv(manual_csv)
    else:
        itens = []
        tipos = [("stock", None)] + ([("fund", "etf")] if incluir_etf else [])
        for tipo, sub in tipos:
            q = {"type": tipo, "limit": 2000, "page": 1}
            if sub:
                q["subType"] = sub
            for _ in range(5):
                r = requests.get(BRAPI_LIST, params=q, headers=HDR, timeout=60)
                r.raise_for_status()
                r.encoding = "utf-8"  # acentos dos nomes
                d = r.json()
                itens += d.get("stocks") or []
                if not d.get("hasNextPage"):
                    break
                q["page"] += 1
        df = pd.DataFrame(itens)
        log(f"brapi (B3): {len(df)} símbolos")
    if df.empty:
        return pd.DataFrame(columns=COLS_UNI)
    df = df.rename(columns={"stock": "symbol"})
    df["symbol"] = df["symbol"].astype(str).str.strip().str.upper()
    df["name"] = df.get("name", df["symbol"]).fillna("").astype(str)
    df["price"] = df.get("close").map(to_float) if "close" in df.columns else None
    df["mcap"] = df.get("market_cap").map(to_float) if "market_cap" in df.columns else None
    df["vol"] = None
    sub = df.get("subType", pd.Series([""] * len(df))).fillna("").astype(str).str.lower()
    typ = df.get("type", pd.Series([""] * len(df))).fillna("").astype(str).str.lower()
    df["tipo"] = ["etf" if (st == "etf" or tp == "etf") else "acao" for st, tp in zip(sub, typ)]
    n0 = len(df)
    acao = (df["tipo"] == "acao") & df["symbol"].str.match(RE_B3) \
        & (df["price"].fillna(0) >= float(params["PrecoMin_BR"])) \
        & (df["mcap"].fillna(0) >= float(params["MCapMin_BR_M"]) * 1e6)
    etf = (df["tipo"] == "etf") & df["symbol"].str.match(r"^[A-Z0-9]{4}11$") \
        & ~df["name"].str.contains(EXCLUIR_ETF) & ~df["symbol"].str.match(RF_B3) \
        & (df["price"].fillna(0) >= float(params["PrecoMin_BR"]))
    if not incluir_etf:
        etf = etf & False
    df = df[acao | etf].drop_duplicates("symbol").copy()
    log(f"B3 após filtros de símbolo/preço/market cap: {len(df)} (de {n0}; ETFs: {(df['tipo'] == 'etf').sum()})")
    df["sector"] = [("ETF" if t == "etf" else (s or "")) for t, s in
                    zip(df["tipo"], df.get("sector", pd.Series([""] * len(df))).fillna(""))]
    df["industry"] = ""
    df["mercado"], df["ysym"] = "BR", df["symbol"] + ".SA"
    return df[COLS_UNI].reset_index(drop=True)


# ----------------------------------------------------------------------------
# 2) Preços e métricas
# ----------------------------------------------------------------------------
def download_precos(tickers, period="2y", batch=250):
    import yfinance as yf
    import pandas as pd
    frames = {}
    for i in range(0, len(tickers), batch):
        chunk = tickers[i:i + batch]
        for attempt in range(3):
            try:
                df = yf.download(chunk, period=period, interval="1d", group_by="ticker",
                                 auto_adjust=False, progress=False, threads=True)
                break
            except Exception as e:
                log(f"  retry download lote {i} ({e})")
                time.sleep(5 * (attempt + 1))
                df = None
        if df is None or df.empty:
            continue
        if len(chunk) == 1:
            frames[chunk[0]] = df
        else:
            for t in chunk:
                if t in df.columns.get_level_values(0):
                    sub = df[t].dropna(how="all")
                    if len(sub) > 0:
                        frames[t] = sub
        log(f"  preços: {min(i + batch, len(tickers))}/{len(tickers)}")
    return frames


def metricas(t, df, params):
    """Calcula as métricas de uma ação a partir do histórico diário."""
    import numpy as np
    df = df.dropna(subset=["Close"])
    if len(df) < 260:
        return None
    c = df["Close"].astype(float)
    h = df["High"].astype(float)
    l = df["Low"].astype(float)
    v = df["Volume"].astype(float).fillna(0)
    n = len(c)
    close = float(c.iloc[-1])
    sma = lambda k: float(c.iloc[-k:].mean()) if n >= k else None
    sma_ago = lambda k, d: float(c.iloc[-(k + d):-d].mean()) if n >= k + d else None
    ret = lambda d: float(close / c.iloc[-1 - d] - 1) if n > d else None
    hi52 = float(h.iloc[-252:].max())
    lo52 = float(l.iloc[-252:].min())
    volmed50 = float(v.iloc[-50:].mean())
    adv = float((c.iloc[-20:] * v.iloc[-20:]).mean()) / 1e6
    lr = np.log(c / c.shift(1)).dropna()
    hv20 = float(lr.iloc[-20:].std() * math.sqrt(252)) if len(lr) >= 20 else None
    tr = np.maximum(h - l, np.maximum((h - c.shift(1)).abs(), (l - c.shift(1)).abs()))
    atr14 = float(tr.iloc[-14:].mean() / close) if n >= 15 else None
    # razão volume em dias de alta / dias de baixa (50 dias)
    chg = c.diff().iloc[-50:]
    v50 = v.iloc[-50:]
    upv = float(v50[chg > 0].sum())
    dnv = float(v50[chg < 0].sum())
    udr = upv / dnv if dnv > 0 else None
    sk, sd, sk_ant = estocastico_lento(h, l, c, int(params["Stoch_N"]),
                                       int(params["Stoch_SuavK"]), int(params["Stoch_SuavD"]))
    r3, r6, r9, r12 = ret(63), ret(126), ret(189), ret(252)
    rs_bruto = None
    if None not in (r3, r6, r9, r12):
        rs_bruto = 2 * r3 + r6 + r9 + r12
    return {
        "Ticker": t, "Data": df.index[-1].date(), "Fech": close,
        "MM50": sma(50), "MM150": sma(150), "MM200": sma(200),
        # desligado no portal (= 0): grava a referência padrão; a view deixa de exigir o critério
        "MM200_22d": sma_ago(200, int(params["TT_MM200_DiasMin"]) or 22),
        "MM200_84d": sma_ago(200, int(params["TT_MM200_DiasPref"]) or 84),
        "Max52s": hi52, "Min52s": lo52, "VolMed50": volmed50, "VolHoje": float(v.iloc[-1]),
        "ADV_M": adv, "Ret3m": r3, "Ret6m": r6, "Ret9m": r9, "Ret12m": r12,
        "Ret1s": ret(5), "Ret1m": ret(21),
        "RS_bruto": rs_bruto, "HV20": hv20, "ATR14_pct": atr14, "UpDownVol50": udr,
        "Stoch_K": sk, "Stoch_D": sd, "Stoch_K_ant": sk_ant,
    }


def serie_suspeita(df, dias=260, salto=1.8):
    """ETF com salto diário > 80% (ou queda > 45%) no último ano: quase sempre desdobramento/grupamento
    não ajustado no Yahoo. ETF não se move assim; a série distorceria máxima/mínima de 52 semanas (A)."""
    c = df["Close"].dropna().astype(float).iloc[-dias:]
    if len(c) < 2:
        return False
    r = (c / c.shift(1)).dropna()
    return bool(((r > salto) | (r < 1 / salto)).any())


def estocastico_lento(h, l, c, n=8, suav_k=3, suav_d=3):
    """Estocástico lento (Lane), escala 0–100.
    %K rápido = (fech − mínima de n) ÷ (máxima de n − mínima de n) × 100
    %K lento  = média simples de suav_k períodos do %K rápido
    %D lento  = média simples de suav_d períodos do %K lento
    Devolve (%K lento hoje, %D lento hoje, %K lento ontem)."""
    if n <= 0 or suav_k <= 0 or suav_d <= 0:  # desligado no portal (Stoch_* = 0)
        return None, None, None
    lo = l.rolling(n).min()
    hi = h.rolling(n).max()
    rng = (hi - lo).where(lambda x: x > 0)
    k_rap = ((c - lo) / rng * 100).fillna(50.0)  # dias sem amplitude (raro) = neutro
    k_rap = k_rap.where(lo.notna())
    k = k_rap.rolling(suav_k).mean()
    d = k.rolling(suav_d).mean()
    val = lambda s, i: float(s.iloc[i]) if len(s) >= -i and s.iloc[i] == s.iloc[i] else None
    return val(k, -1), val(d, -1), val(k, -2)


def trend_template(m, params):
    # cada regra pode ser desligada no portal (TT_C1, TT_C2, TT_C4, TT_C5 = 0; TT_MM200_DiasMin = 0): desligada = não exige
    liga = lambda k: float(params.get(k, 1)) > 0
    try:
        c1 = not liga("TT_C1") or (m["Fech"] > m["MM150"] and m["Fech"] > m["MM200"])
        c2 = not liga("TT_C2") or m["MM150"] > m["MM200"]
        c3 = not liga("TT_MM200_DiasMin") or m["MM200"] > m["MM200_22d"]
        c4 = not liga("TT_C4") or m["MM50"] > m["MM150"] > m["MM200"]
        c5 = not liga("TT_C5") or m["Fech"] > m["MM50"]
        c6 = m["Fech"] >= m["Min52s"] * (1 + float(params["TT_AcimaMin52s"]))
        c7 = m["Fech"] >= m["Max52s"] * (1 - float(params["TT_AbaixoMax52s"]))
        return bool(c1 and c2 and c3 and c4 and c5 and c6 and c7)
    except TypeError:
        return False


def tlong_b3(m, params):
    """T-long da regra 1b (B3, A): preço > MM50 > MM200; MM200 não caindo; ≥ 15% acima da mín. 52s;
    até 30% abaixo da máx. 52s; RS (percentil B3) ≥ 50."""
    try:
        return bool(m["Fech"] > m["MM50"] > m["MM200"] and m["MM200"] >= m["MM200_22d"]
                    and m["Fech"] >= m["Min52s"] * (1 + float(params["BR_AcimaMin52s"]))
                    and m["Fech"] >= m["Max52s"] * (1 - float(params["BR_AbaixoMax52s"]))
                    and (m.get("RS_pct") or 0) >= float(params["BR_RSMin"]))
    except TypeError:
        return False


def busca_detalhes(r, params):
    """Quem tem fundamentos/opções buscados: TT 8/8 com RS >= RS_MinBusca; na B3 com BR_Tendencia = 1, o T-long."""
    if r.get("Mercado") == "BR" and float(params.get("BR_Tendencia", 0)) >= 1:
        return tlong_b3(r, params)
    return trend_template(r, params) and (r["RS_pct"] or 0) >= float(params["RS_MinBusca"])


# ----------------------------------------------------------------------------
# 3) Fundamentos (yfinance)
# ----------------------------------------------------------------------------
def _yoy(a, b):
    """Crescimento a/a; None se base <= 0 (turnaround tratado à parte)."""
    if a is None or b is None or b <= 0:
        return None
    return a / b - 1


# --- SEC EDGAR (XBRL companyfacts): receita e lucro trimestrais, oficial e gratuito.
# A SEC exige um User-Agent com nome e e-mail de contato (SEC_USER_AGENT no .env).
SEC_TAGS_REC = ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues",
                "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet",
                "SalesRevenueGoodsNet", "RevenuesNetOfInterestExpense"]
SEC_TAGS_LL = ["NetIncomeLoss", "ProfitLoss", "NetIncomeLossAvailableToCommonStockholdersBasic"]
SEC_TAGS_LB = ["GrossProfit"]
_SEC = {"ciks": None, "ultimo": 0.0}


def _sec_get(url):
    import requests
    ua = os.environ.get("SEC_USER_AGENT", "").strip()
    if not ua:
        return None
    espera = 0.12 - (time.time() - _SEC["ultimo"])  # limite da SEC: 10 req/s
    if espera > 0:
        time.sleep(espera)
    _SEC["ultimo"] = time.time()
    r = requests.get(url, headers={"User-Agent": ua, "Accept-Encoding": "gzip, deflate"}, timeout=30)
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.json()


def sec_cik(t):
    if _SEC["ciks"] is None:
        _SEC["ciks"] = {}
        d = _sec_get("https://www.sec.gov/files/company_tickers.json") or {}
        for v in d.values():
            _SEC["ciks"][str(v.get("ticker", "")).upper()] = int(v["cik_str"])
    return _SEC["ciks"].get(t.upper().replace(".", "-")) or _SEC["ciks"].get(t.upper())


def _sec_serie(facts, tags):
    """{fim_do_trimestre: valor} com trimestres discretos; o 4º trimestre (que só sai no 10-K
    como valor anual) é derivado como anual − 3 trimestres. Para cada data, vale a 1ª tag da
    lista que tiver o dado e, dentro dela, o arquivamento mais recente (reapresentações)."""
    gaap = (facts or {}).get("facts", {}).get("us-gaap", {})
    tri, anual = {}, {}
    for tag in tags:
        unid = gaap.get(tag, {}).get("units", {}).get("USD", [])
        tq, ta = {}, {}
        for f in unid:
            try:
                ini = dt.date.fromisoformat(f["start"])
                fim = dt.date.fromisoformat(f["end"])
                val = float(f["val"])
            except (KeyError, TypeError, ValueError):
                continue
            dias = (fim - ini).days
            arq = f.get("filed", "")
            if 80 <= dias <= 100:
                if fim not in tq or arq > tq[fim][0]:
                    tq[fim] = (arq, val, ini)
            elif 350 <= dias <= 380:
                if fim not in ta or arq > ta[fim][0]:
                    ta[fim] = (arq, val, ini)
        for fim, v in tq.items():
            if not any(abs((fim - x).days) <= 10 for x in tri):
                tri[fim] = (v[1], v[2])
        for fim, v in ta.items():
            if not any(abs((fim - x).days) <= 10 for x in anual):
                anual[fim] = (v[1], v[2])
    serie = {fim: v[0] for fim, v in tri.items()}
    for fim, (val, ini) in anual.items():
        if any(abs((fim - x).days) <= 10 for x in serie):
            continue
        dentro = [v for x, (v, i0) in tri.items() if i0 >= ini - dt.timedelta(days=10) and x < fim - dt.timedelta(days=20)]
        if len(dentro) == 3:
            serie[fim] = val - sum(dentro)
    return serie


def sec_trimestres(t):
    """{fim: {"rev", "ni", "gp"}} pela SEC; {} se sem SEC_USER_AGENT, sem CIK ou sem us-gaap."""
    if not os.environ.get("SEC_USER_AGENT", "").strip():
        return {}
    cik = sec_cik(t)
    if not cik:
        return {}
    facts = _sec_get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json")
    rev = _sec_serie(facts, SEC_TAGS_REC)
    ni = _sec_serie(facts, SEC_TAGS_LL)
    gp = _sec_serie(facts, SEC_TAGS_LB)

    def perto(d, ser):
        for x, v in ser.items():
            if abs((x - d).days) <= 10:
                return v
        return None
    return {d: {"rev": v, "ni": perto(d, ni), "gp": perto(d, gp)} for d, v in rev.items()}


# ----------------------------------------------------------------------------
# 3b) B3: DRE trimestral pela CVM (dados abertos, oficiais e gratuitos)
#     ITR (1º–3º trimestres) + DFP (ano; 4º tri = ano − 9 meses) + FCA (ticker → CNPJ)
# ----------------------------------------------------------------------------
CVM_BASE = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC"
CVM_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "saida", "cvm")
CVM_DIAS = 7  # a CVM atualiza os arquivos toda semana
_CVM = {"carregado": False, "q": {}, "tk": {}, "fin": set(), "erro": None}


def _cvm_baixa(tipo, ano):
    """Baixa (ou reaproveita, se tiver menos de CVM_DIAS) o zip anual da CVM. None se não existir."""
    import requests
    os.makedirs(CVM_DIR, exist_ok=True)
    nome = f"{tipo.lower()}_cia_aberta_{ano}.zip"
    arq = os.path.join(CVM_DIR, nome)
    if os.path.exists(arq) and time.time() - os.path.getmtime(arq) < CVM_DIAS * 86400:
        return arq
    try:
        r = requests.get(f"{CVM_BASE}/{tipo}/DADOS/{nome}", headers=HDR, timeout=180, stream=True)
        if r.status_code == 404:
            return None
        r.raise_for_status()
        tmp = arq + ".tmp"
        with open(tmp, "wb") as fh:
            for bloco in r.iter_content(1 << 20):
                fh.write(bloco)
        os.replace(tmp, arq)
        log(f"  CVM: {nome} baixado ({os.path.getsize(arq) / 1e6:.0f} MB)")
    except Exception as e:
        if not os.path.exists(arq):
            log(f"  aviso: CVM {nome} falhou ({str(e)[:80]})")
            return None
        log(f"  aviso: CVM {nome} não atualizou ({str(e)[:60]}); usando a cópia antiga")
    return arq


def _cvm_dre(zipf, tipo, ano):
    """Linhas da DRE (receita 3.01, resultado bruto 3.03, contas de 2º nível e LPA 3.99.01.xx), consolidada
    quando houver, senão individual."""
    import zipfile
    import pandas as pd
    cols = ["CNPJ_CIA", "DT_REFER", "VERSAO", "ESCALA_MOEDA", "DT_INI_EXERC", "DT_FIM_EXERC",
            "CD_CONTA", "DS_CONTA", "VL_CONTA"]
    partes = []
    with zipfile.ZipFile(zipf) as z:
        for sufixo in ("con", "ind"):
            nome = f"{tipo.lower()}_cia_aberta_DRE_{sufixo}_{ano}.csv"
            if nome not in z.namelist():
                continue
            df = pd.read_csv(z.open(nome), sep=";", encoding="latin-1", dtype=str, usecols=cols)
            df = df[df["CD_CONTA"].str.match(r"^3\.\d\d$|^3\.99\.01\.\d\d$")]
            df["con"] = sufixo == "con"
            partes.append(df)
    return pd.concat(partes, ignore_index=True) if partes else None


def _cvm_tickers():
    """Código de negociação → CNPJ pelo Formulário Cadastral (FCA), o mais recente disponível."""
    import zipfile
    import pandas as pd
    ano = dt.date.today().year
    for a in (ano, ano - 1):
        zf = _cvm_baixa("FCA", a)
        if not zf:
            continue
        with zipfile.ZipFile(zf) as z:
            nome = next((n for n in z.namelist() if "valor_mobiliario" in n), None)
            if not nome:
                continue
            df = pd.read_csv(z.open(nome), sep=";", encoding="latin-1", dtype=str)
        ccnpj = next(c for c in df.columns if c.lower().startswith("cnpj"))
        ccod = next(c for c in df.columns if "negocia" in c.lower() and "codigo" in c.lower().replace("ó", "o"))
        df = df.dropna(subset=[ccod])
        return {str(k).strip().upper(): v for k, v in zip(df[ccod], df[ccnpj])}
    return {}


def _cvm_carrega():
    """Monta, uma vez por rodada, a série trimestral {CNPJ: {fim: {rev, gp, ni, eps}}}."""
    import pandas as pd
    _CVM["carregado"] = True
    try:
        _CVM["tk"] = _cvm_tickers()
        ano = dt.date.today().year
        frames = []
        for tipo in ("ITR", "DFP"):
            for a in (ano, ano - 1, ano - 2, ano - 3):
                zf = _cvm_baixa(tipo, a)
                if zf:
                    d = _cvm_dre(zf, tipo, a)
                    if d is not None:
                        frames.append(d)
        if not frames or not _CVM["tk"]:
            _CVM["erro"] = "sem arquivos da CVM"
            return
        df = pd.concat(frames, ignore_index=True)
        # versão mais recente de cada documento (reapresentações)
        df["VERSAO"] = pd.to_numeric(df["VERSAO"], errors="coerce").fillna(1)
        df = df[df["VERSAO"] == df.groupby(["CNPJ_CIA", "DT_REFER"])["VERSAO"].transform("max")]
        # consolidada quando a empresa tem; senão individual
        tem_con = df.groupby("CNPJ_CIA")["con"].transform("max")
        df = df[df["con"] == tem_con]
        v = pd.to_numeric(df["VL_CONTA"], errors="coerce")
        esc = df["ESCALA_MOEDA"].fillna("").str.upper().eq("MIL") & ~df["CD_CONTA"].str.startswith("3.99")
        df["v"] = v.where(~esc, v * 1000)
        df["ini"] = pd.to_datetime(df["DT_INI_EXERC"], errors="coerce").dt.date
        df["fim"] = pd.to_datetime(df["DT_FIM_EXERC"], errors="coerce").dt.date
        df = df.dropna(subset=["ini", "fim", "v"])
        # lucro do período: a conta de 2º nível "Lucro/Prejuízo ... do Período/Exercício" (3.11 na maioria)
        eh_ll = df["CD_CONTA"].str.match(r"^3\.\d\d$") & df["DS_CONTA"].fillna("").str.contains(
            r"lucro.*(per[ií]odo|exerc[ií]cio)|preju[ií]zo.*(per[ií]odo|exerc[ií]cio)", case=False, regex=True)
        cod_ll = df[eh_ll].groupby("CNPJ_CIA")["CD_CONTA"].max()
        df["campo"] = None
        df.loc[df["CD_CONTA"] == "3.01", "campo"] = "rev"
        # bancos e seguradoras: 3.01 é receita de intermediação/prêmios, não comparável a vendas (A)
        _CVM["fin"] = set(df.loc[(df["CD_CONTA"] == "3.01") & df["DS_CONTA"].fillna("").str.contains(
            r"intermedia|pr[eê]mios|seguro|financeira", case=False, regex=True), "CNPJ_CIA"])
        df.loc[df["CD_CONTA"] == "3.03", "campo"] = "gp"
        df.loc[df["CD_CONTA"] == df["CNPJ_CIA"].map(cod_ll), "campo"] = "ni"
        lpa = df[df["CD_CONTA"].str.startswith("3.99.01.")]
        lpa = lpa[lpa["CD_CONTA"] == lpa.groupby("CNPJ_CIA")["CD_CONTA"].transform("min")]  # 1ª classe (ON)
        df.loc[lpa.index, "campo"] = "eps"
        df = df.dropna(subset=["campo"]).drop_duplicates(["CNPJ_CIA", "campo", "ini", "fim"], keep="last")
        # LPA = 0 é "não preenchido" em muitas empresas (BBAS3, VALE3...): vira ausente
        df = df[~((df["campo"] == "eps") & (df["v"] == 0))]
        per = {}  # CNPJ → {(ini, fim): {campo: valor}}
        for r in df.itertuples(index=False):
            per.setdefault(r.CNPJ_CIA, {}).setdefault((r.ini, r.fim), {})[r.campo] = r.v
        q = {}
        for cnpj, pp in per.items():
            s = {}
            fins = sorted({f for (_, f) in pp})
            for f in fins:
                tri = next((vals for (i, ff), vals in pp.items() if ff == f and 80 <= (f - i).days <= 100), None)
                if tri is None and f.month == 12:
                    # 4º trimestre = ano − 9 meses (a DFP só traz o ano)
                    ano_v = next((vals for (i, ff), vals in pp.items() if ff == f and (f - i).days > 350), None)
                    nove = next((vals for (i, ff), vals in pp.items()
                                 if ff.year == f.year and ff.month == 9 and i == dt.date(f.year, 1, 1)), None)
                    if ano_v and nove:
                        tri = {k: ano_v[k] - nove[k] for k in ano_v
                               if ano_v.get(k) is not None and nove.get(k) is not None}
                if tri and tri.get("rev") is not None:
                    s[f] = tri
            if s:
                q[cnpj] = s
        _CVM["q"] = q
        log(f"  CVM: DRE trimestral de {len(q)} empresas; {len(_CVM['tk'])} códigos de negociação")
    except Exception as e:
        _CVM["erro"] = f"{e.__class__.__name__}: {str(e)[:80]}"
        log(f"  aviso: CVM falhou ({_CVM['erro']}) — B3 segue só com o Yahoo")


def cvm_trimestres(t):
    """{fim: {"rev", "gp", "ni", "eps"}} de uma ação da B3 pela CVM; {} se não achar."""
    if not _CVM["carregado"]:
        _cvm_carrega()
    cnpj = _CVM["tk"].get(t.upper())
    if not cnpj:  # outra classe da mesma empresa (PETR3 ↔ PETR4, unit)
        cnpj = next((c for k, c in _CVM["tk"].items() if k[:4] == t[:4].upper()), None)
    return dict(_CVM["q"].get(cnpj, {})) if cnpj else {}


def cvm_financeira(t):
    """True para banco/seguradora (receita de intermediação ou prêmios)."""
    cnpj = _CVM["tk"].get(t.upper()) or next((c for k, c in _CVM["tk"].items() if k[:4] == t[:4].upper()), None)
    return bool(cnpj and cnpj in _CVM["fin"])


def junta_dre(sec, yahoo, nome="SEC"):
    """Série trimestral (mais recente primeiro) unindo SEC (ou CVM) e Yahoo. A fonte oficial é a base; o Yahoo
    entra nos trimestres que ela ainda não tem (o 10-Q/ITR sai dias/semanas depois do balanço)."""
    serie = dict(sec)
    for d, v in yahoo.items():
        if v.get("rev") is None:
            continue
        if not any(abs((d - x).days) <= 10 for x in serie):
            serie[d] = v
    fonte = f"{nome}+Yahoo" if sec and len(serie) > len(sec) else (nome if sec else ("Yahoo" if serie else None))
    return sorted(serie.items(), key=lambda kv: kv[0], reverse=True), fonte


def metricas_dre(serie):
    """Crescimentos de receita a/a (Q0..Q3), receitas e margens a partir da série unida.
    O a/a casa cada trimestre com o de ~1 ano antes pela data (não pela posição)."""
    out = {}
    if not serie:
        return out

    def ano_antes(i):
        d0 = serie[i][0]
        for d, v in serie[i + 1:]:
            if 345 <= (d0 - d).days <= 385:
                return v
        return None

    def at(i):
        return serie[i][1] if i < len(serie) else None

    def marg(v, k):
        if v is None or v.get(k) is None or not v.get("rev"):
            return None
        return v[k] / v["rev"]

    for i, lab in ((0, "Rec_Q0_M"), (1, "Rec_Q1_M"), (4, "Rec_Q4_M"), (5, "Rec_Q5_M")):
        v = at(i)
        out[lab] = (v["rev"] / 1e6) if v and v.get("rev") is not None else None
    for i in range(4):
        v = at(i)
        b = ano_antes(i) if v else None
        out[f"Recg_Q{i}"] = _yoy(v.get("rev"), b.get("rev")) if (v and b) else None
    for i in (0, 1, 2, 4, 5, 6):
        out[f"MargLiq_Q{i}"] = marg(at(i), "ni")
    for i in (0, 1, 4):
        out[f"MargBruta_Q{i}"] = marg(at(i), "gp")
    return out


def fundamentos(t, spot, r_retry=2, ysym=None, usa_sec=True):
    import yfinance as yf
    import pandas as pd
    out = {"Ticker": t, "Obs": ""}
    tk = yf.Ticker(ysym or t)
    # --- datas de balanço e EPS reportado por trimestre
    eps = []
    nxt = None
    last = None
    for attempt in range(r_retry + 1):
        try:
            ed = tk.get_earnings_dates(limit=16)
            if ed is not None and len(ed) > 0:
                ed = ed.sort_index(ascending=False)
                now = pd.Timestamp.now(tz=ed.index.tz) if ed.index.tz is not None else pd.Timestamp.now()
                fut = ed[ed.index > now]
                past = ed[ed.index <= now]
                if len(fut) > 0:
                    nxt = fut.index.min().date()
                past = past.dropna(subset=["Reported EPS"])
                if len(past) > 0:
                    last = past.index.max().date()
                    eps = [to_float(x) for x in past["Reported EPS"].tolist()]
                    surp = [to_float(x) for x in past["Surprise(%)"].tolist()]
                    out["Surpresa_Q0"] = (surp[0] / 100.0) if len(surp) > 0 and surp[0] is not None else None
                    out["Surpresa_Q1"] = (surp[1] / 100.0) if len(surp) > 1 and surp[1] is not None else None
            break
        except Exception as e:
            if attempt == r_retry:
                out["Obs"] += f"earnings_dates: {str(e)[:60]}; "
            time.sleep(2)
    cv = {}
    eps_e_lucro = False
    if not usa_sec:
        # B3: lucro por ação oficial da CVM (ITR/DFP), no lugar do EPS do Yahoo (A)
        try:
            cv = cvm_trimestres(t)
        except Exception as e:
            out["Obs"] += f"CVM: {str(e)[:60]}; "
        if cv:
            fins = sorted(cv, reverse=True)
            # só trimestres seguidos (sem buraco), para EPS_Q0..Q7 casarem com o ano anterior pela posição
            n = 1
            while n < len(fins) and 80 <= (fins[n - 1] - fins[n]).days <= 100:
                n += 1
            fins = fins[:n]
            seq = [cv[f].get("eps") for f in fins]
            if any(x is None for x in seq[:8]):  # LPA faltando em algum trimestre: usa o lucro em todos
                seq = [cv[f].get("ni") for f in fins]  # sem LPA: lucro líquido (mesmo crescimento se as ações não mudaram)
                eps_e_lucro = True
                out["Obs"] += "B3: crescimento do lucro pelo lucro líquido (sem LPA na CVM); "
            eps = seq[:8]
            last = last or fins[0]
    out["UltBalanco"] = last
    out["ProxBalanco"] = nxt
    for i in range(8):
        out[f"EPS_Q{i}"] = eps[i] if i < len(eps) else None
    turn = False
    for i in range(4):
        a = out.get(f"EPS_Q{i}")
        b = out.get(f"EPS_Q{i+4}")
        out[f"EPSg_Q{i}"] = _yoy(a, b)
        # turnaround: prejuízo (ou zero) virando lucro em um dos 2 últimos trimestres (M: 1–2 trimestres)
        if i <= 1 and a is not None and b is not None and b <= 0 and a > 0:
            turn = True
    out["Turnaround"] = "S" if turn else "N"
    if not eps_e_lucro and len(eps) >= 4 and spot and all(x is not None for x in eps[:4]) and sum(eps[:4]) > 0:
        out["PE_trailing"] = spot / sum(eps[:4])
    # --- DRE trimestral (receita, lucro, margens): SEC EDGAR + Yahoo para o trimestre mais recente
    yq = {}
    try:
        q = tk.quarterly_income_stmt
        if q is not None and not q.empty:
            def row(name):
                if name in q.index:
                    return {pd.Timestamp(c).date(): to_float(v) for c, v in q.loc[name].items()}
                return {}
            rev, ni, gp = row("Total Revenue"), row("Net Income"), row("Gross Profit")
            for d in rev:
                yq[d] = {"rev": rev.get(d), "ni": ni.get(d), "gp": gp.get(d)}
    except Exception as e:
        out["Obs"] += f"DRE yahoo: {str(e)[:60]}; "
    sq = {}
    try:
        sq = sec_trimestres(t) if usa_sec else {f: {k: v[k] for k in ("rev", "ni", "gp") if k in v} for f, v in cv.items()}
    except Exception as e:
        out["Obs"] += f"DRE sec: {str(e)[:60]}; "
    if not usa_sec and not sq:
        out["Obs"] += "B3: sem DRE na CVM, só Yahoo; "
    serie, fonte = junta_dre(sq, yq, "SEC" if usa_sec else "CVM")
    out["Fonte_DRE"] = fonte
    out["Trim_DRE"] = len(serie)
    out.update(metricas_dre(serie))
    if not usa_sec and sq and cvm_financeira(t):
        for k in [c for c in out if c.startswith(("Recg_", "MargLiq_", "MargBruta_"))]:
            out[k] = None
        out["Obs"] += "banco/seguradora: receita e margem não comparáveis (fora da nota); "
    if not usa_sec:
        # B3 (reorganizações, base minúscula): trimestre-base minúsculo gera receita a/a absurda → descarta acima de +500% (A)
        for k in [c for c in out if c.startswith("Recg_")]:
            v = out.get(k)
            if isinstance(v, (int, float)) and v > 5:
                out[k] = None
                out["Obs"] += f"{k} > 500% descartado; "
    # --- revisão de estimativas (exige crumb do Yahoo; pode falhar)
    try:
        et = tk.eps_trend
        if et is not None and not et.empty and "current" in et.columns and "30daysAgo" in et.columns:
            for idx, lab in (("0y", "EstRev_0y_30d"), ("+1y", "EstRev_1y_30d")):
                if idx in et.index:
                    cur, ago = to_float(et.loc[idx, "current"]), to_float(et.loc[idx, "30daysAgo"])
                    out[lab] = _yoy(cur, ago) if (cur is not None and ago not in (None, 0)) else None
    except Exception:
        pass
    try:
        er = tk.eps_revisions
        if er is not None and not er.empty and "0y" in er.index:
            out["EstRev_Up30"] = to_float(er.loc["0y"].get("upLast30days"))
            out["EstRev_Dn30"] = to_float(er.loc["0y"].get("downLast30days"))
    except Exception:
        pass
    return out


# ----------------------------------------------------------------------------
# 4) Opções — Nasdaq option chain (fallback yfinance)
# ----------------------------------------------------------------------------
MESES = {m: i for i, m in enumerate(
    ["January", "February", "March", "April", "May", "June", "July", "August",
     "September", "October", "November", "December"], 1)}


def chain_nasdaq(t, assetclass="stocks"):
    import requests
    url = (f"https://api.nasdaq.com/api/quote/{t}/option-chain?assetclass={assetclass}"
           "&fromdate=all&todate=undefined&excode=oprac&callput=call&money=all&type=all&limit=0")
    r = requests.get(url, headers=HDR, timeout=25)
    r.raise_for_status()
    d = r.json().get("data") or {}
    rows = (d.get("table") or {}).get("rows") or []
    out = []  # (expiry date, strike, bid, ask, last, vol, oi)
    cur = None
    for row in rows:
        grp = (row.get("expirygroup") or "").strip()
        if grp:
            m = re.match(r"([A-Za-z]+) (\d+), (\d{4})", grp)
            if m:
                cur = dt.date(int(m.group(3)), MESES.get(m.group(1), 1), int(m.group(2)))
            continue
        if cur is None:
            continue
        k = to_float(row.get("strike"))
        if k is None:
            continue
        out.append((cur, k, to_float(row.get("c_Bid")), to_float(row.get("c_Ask")),
                    to_float(row.get("c_Last")), to_float(row.get("c_Volume")) or 0.0,
                    to_float(row.get("c_Openinterest")) or 0.0, None))
    spot = None
    m = re.search(r"\$([\d.,]+)", d.get("lastTrade") or "")
    if m:
        spot = to_float(m.group(1))
    return out, spot


def chain_yfinance(t):
    import yfinance as yf
    tk = yf.Ticker(t)
    exps = tk.options
    out = []
    for e in exps:
        try:
            ch = tk.option_chain(e).calls
        except Exception:
            continue
        ed = dt.date.fromisoformat(e)
        for _, r in ch.iterrows():
            out.append((ed, to_float(r.get("strike")), to_float(r.get("bid")), to_float(r.get("ask")),
                        to_float(r.get("lastPrice")), to_float(r.get("volume")) or 0.0,
                        to_float(r.get("openInterest")) or 0.0, to_float(r.get("impliedVolatility"))))
    return out, None


def analisa_opcoes(t, spot, hv20, params, hoje=None, assetclass="stocks"):
    hoje = hoje or dt.date.today()
    r = float(params["TaxaLivreRisco"])
    dte_min, dte_max = int(params["Opt_DTEMin"]), int(params["Opt_DTEMax"])
    delta_alvo = float(params["Opt_DeltaAlvo"])
    out = {"Ticker": t, "HV20": hv20, "Obs": ""}
    rows, fonte = [], None
    try:
        rows, sp = chain_nasdaq(t, assetclass)
        fonte = "nasdaq"
        if spot is None:
            spot = sp
    except Exception as e:
        out["Obs"] += f"nasdaq: {str(e)[:50]}; "
    if not rows:
        try:
            rows, _ = chain_yfinance(t)
            fonte = "yfinance"
        except Exception as e:
            out["Obs"] += f"yf: {str(e)[:50]}; "
    out["Fonte"] = fonte
    out["Spot"] = spot
    if not rows or spot is None:
        out["Obs"] += "sem cadeia; "
        return out
    # escolhe o vencimento: dentro da faixa de DTE, o de maior OI; senão o mais próximo >= 45 dias
    by_exp = {}
    for row in rows:
        by_exp.setdefault(row[0], []).append(row)
    cands = []
    for ed, lst in by_exp.items():
        dte = (ed - hoje).days
        oi = sum(x[6] for x in lst)
        vol = sum(x[5] for x in lst)
        cands.append((ed, dte, oi, vol))
    na_faixa = [c for c in cands if dte_min <= c[1] <= dte_max]
    if na_faixa:
        esc = max(na_faixa, key=lambda c: c[2])
        out["DTE_na_faixa"] = "S"
    else:
        alt = [c for c in cands if c[1] >= 45]
        if not alt:
            out["Obs"] += "nenhum vencimento >= 45 dias; "
            return out
        esc = min(alt, key=lambda c: c[1])
        out["DTE_na_faixa"] = "N"
    ed, dte, oi_tot, vol_tot = esc
    out.update({"Vencimento": ed, "DTE": dte, "OI_calls_venc": oi_tot, "Vol_calls_venc": vol_tot})
    T = max(dte, 1) / 365.0
    lst = sorted(by_exp[ed], key=lambda x: x[1])
    def quote(row):
        _, k, bid, ask, last, vol, oi, iv_src = row
        mid = None
        if bid is not None and ask is not None and ask > 0:
            mid = 0.5 * (bid + ask)
        elif last:
            mid = last
        spread = (ask - bid) / mid if (bid is not None and ask is not None and mid) else None
        iv = iv_src if iv_src else implied_vol_call(mid, spot, k, T, r)
        return k, bid, ask, mid, spread, oi, vol, iv
    # ATM
    atm = min(lst, key=lambda x: abs(x[1] - spot))
    k, bid, ask, mid, spread, oi, vol, iv = quote(atm)
    out.update({"ATM_strike": k, "ATM_bid": bid, "ATM_ask": ask, "ATM_mid": mid, "ATM_spread_pct": spread,
                "ATM_OI": oi, "ATM_vol": vol, "ATM_IV": iv})
    if iv and hv20:
        out["IV_HV"] = iv / hv20
    # ITM com delta mais próximo do alvo (usa IV do próprio strike; se faltar, usa IV ATM)
    best = None
    for row in lst:
        if row[1] > spot:  # só strikes abaixo do spot (ITM)
            continue
        k2, bid2, ask2, mid2, spread2, oi2, vol2, iv2 = quote(row)
        iv_use = iv2 or iv
        if not iv_use or mid2 is None:
            continue
        _, d, g, th = bs_call(spot, k2, T, r, iv_use)
        score = abs(d - delta_alvo)
        if best is None or score < best[0]:
            best = (score, k2, bid2, ask2, mid2, spread2, oi2, vol2, iv_use, d, g, th)
    if best:
        _, k2, bid2, ask2, mid2, spread2, oi2, vol2, iv2, d, g, th = best
        out.update({"ITM_strike": k2, "ITM_bid": bid2, "ITM_ask": ask2, "ITM_mid": mid2,
                    "ITM_spread_pct": spread2, "ITM_OI": oi2, "ITM_vol": vol2, "ITM_IV": iv2,
                    "ITM_delta": d, "ITM_gamma": g, "ITM_theta_dia": abs(th)})
    else:
        out["Obs"] += "sem strike ITM com cotação; "
    return out


# ----------------------------------------------------------------------------
# 5) Modo demo (dados sintéticos)
# ----------------------------------------------------------------------------
def demo_data(params, n=150, seed=7):
    import numpy as np
    import pandas as pd
    rnd = random.Random(seed)
    nprnd = np.random.default_rng(seed)
    setores = ["Technology", "Health Care", "Industrials", "Consumer Discretionary", "Finance", "Energy"]
    frames, uni = {}, []
    idx = pd.bdate_range(end=dt.date.today(), periods=520)
    for i in range(n):
        t = f"DEMO{i:03d}"
        drift = rnd.uniform(-0.0005, 0.0025)
        vol = rnd.uniform(0.015, 0.045)
        r = nprnd.normal(drift, vol, len(idx))
        price = 20 * np.exp(np.cumsum(r)) * rnd.uniform(0.5, 8)
        high = price * (1 + np.abs(nprnd.normal(0, 0.01, len(idx))))
        low = price * (1 - np.abs(nprnd.normal(0, 0.01, len(idx))))
        volu = nprnd.integers(200_000, 5_000_000, len(idx)).astype(float)
        df = pd.DataFrame({"Open": price, "High": high, "Low": low, "Close": price,
                           "Adj Close": price, "Volume": volu}, index=idx)
        frames[t] = df
        uni.append({"symbol": t, "name": f"Demo Company {i}", "sector": rnd.choice(setores),
                    "industry": "Demo", "mcap": rnd.uniform(3e8, 5e11), "price": price[-1], "vol": volu[-1],
                    "mercado": "US", "tipo": "acao", "ysym": t})
    for t in INDICES:
        r = nprnd.normal(0.0004, 0.01, len(idx))
        price = 400 * np.exp(np.cumsum(r))
        frames[t] = pd.DataFrame({"Open": price, "High": price * 1.005, "Low": price * 0.995, "Close": price,
                                  "Adj Close": price, "Volume": 5e7}, index=idx)
    return pd.DataFrame(uni), frames


def demo_fund(t, spot, rnd):
    base = rnd.uniform(0.2, 2.0)
    g = [rnd.uniform(-0.2, 0.9) for _ in range(4)]
    eps = [None] * 8
    for i in range(4):
        eps[i + 4] = base * (1 + rnd.uniform(-0.1, 0.1))
        eps[i] = eps[i + 4] * (1 + g[i])
    out = {"Ticker": t, "UltBalanco": dt.date.today() - dt.timedelta(days=rnd.randint(5, 80)),
           "ProxBalanco": dt.date.today() + dt.timedelta(days=rnd.randint(3, 90)), "Obs": "demo"}
    for i in range(8):
        out[f"EPS_Q{i}"] = eps[i]
    for i in range(4):
        out[f"EPSg_Q{i}"] = _yoy(eps[i], eps[i + 4])
    out["Turnaround"] = "N"
    out["Surpresa_Q0"] = rnd.uniform(-0.1, 0.2)
    out["Surpresa_Q1"] = rnd.uniform(-0.1, 0.2)
    rev = rnd.uniform(200, 5000)
    rg0, rg1 = rnd.uniform(-0.1, 0.6), rnd.uniform(-0.1, 0.6)
    out.update({"Rec_Q0_M": rev * (1 + rg0), "Rec_Q1_M": rev * (1 + rg1), "Rec_Q4_M": rev, "Rec_Q5_M": rev,
                "Recg_Q0": rg0, "Recg_Q1": rg1})
    mb = rnd.uniform(0.3, 0.7)
    ml = rnd.uniform(0.05, 0.3)
    out.update({"MargBruta_Q0": mb + rnd.uniform(-0.03, 0.03), "MargBruta_Q1": mb, "MargBruta_Q4": mb,
                "MargLiq_Q0": ml + rnd.uniform(-0.03, 0.03), "MargLiq_Q1": ml, "MargLiq_Q4": ml,
                "EstRev_0y_30d": rnd.uniform(-0.05, 0.08), "EstRev_1y_30d": rnd.uniform(-0.05, 0.08),
                "PE_trailing": spot / max(sum(x for x in eps[:4]), 0.01)})
    out.update({"Recg_Q2": rnd.uniform(-0.1, 0.6), "Recg_Q3": rnd.uniform(-0.1, 0.6),
                "MargLiq_Q2": ml, "MargLiq_Q5": ml, "MargLiq_Q6": ml,
                "EstRev_Up30": rnd.randint(0, 8), "EstRev_Dn30": rnd.randint(0, 4),
                "Trim_DRE": 8, "Fonte_DRE": "demo"})
    return out


def demo_opc(t, spot, hv20, params, rnd):
    T = 90 / 365.0
    iv = hv20 * rnd.uniform(0.9, 1.6)
    out = {"Ticker": t, "Fonte": "demo", "Spot": spot, "Vencimento": dt.date.today() + dt.timedelta(days=90),
           "DTE": 90, "DTE_na_faixa": "S", "HV20": hv20, "IV_HV": iv / hv20, "Obs": "demo"}
    k_atm = round(spot)
    p, d, g, th = bs_call(spot, k_atm, T, 0.04, iv)
    sp = rnd.uniform(0.01, 0.12)
    out.update({"ATM_strike": k_atm, "ATM_mid": p, "ATM_bid": p * (1 - sp / 2), "ATM_ask": p * (1 + sp / 2),
                "ATM_spread_pct": sp, "ATM_OI": rnd.randint(50, 5000), "ATM_vol": rnd.randint(0, 800), "ATM_IV": iv})
    k_itm = round(spot * 0.92)
    p, d, g, th = bs_call(spot, k_itm, T, 0.04, iv)
    sp = rnd.uniform(0.01, 0.12)
    out.update({"ITM_strike": k_itm, "ITM_mid": p, "ITM_bid": p * (1 - sp / 2), "ITM_ask": p * (1 + sp / 2),
                "ITM_spread_pct": sp, "ITM_OI": rnd.randint(50, 5000), "ITM_vol": rnd.randint(0, 800), "ITM_IV": iv,
                "ITM_delta": d, "ITM_gamma": g, "ITM_theta_dia": abs(th),
                "OI_calls_venc": rnd.randint(500, 80000), "Vol_calls_venc": rnd.randint(100, 20000)})
    return out


# ----------------------------------------------------------------------------
# 6) Gravação no banco
# ----------------------------------------------------------------------------
RENOMEIA = {"max52s": "max52", "min52s": "min52", "marketcap_m": "mcap_m", "updownvol50": "updown_vol50",
            "ultbalanco": "ult_balanco", "proxbalanco": "prox_balanco"}
DESCARTA = {"tt_script", "fund_buscado", "opc_buscado"}
BOOLS = {"turnaround", "dte_na_faixa"}


def para_db(row, cols):
    """Converte um dicionário de trabalho em {coluna_do_banco: valor}."""
    out = {}
    for c in cols:
        k = c.lower()
        if k in DESCARTA:
            continue
        k = RENOMEIA.get(k, k)
        v = row.get(c)
        if k in BOOLS:
            v = (v == "S") if isinstance(v, str) else (bool(v) if v is not None else None)
        elif isinstance(v, float):
            v = nz(v, 6)
        if k == "rs_pct" and v is not None:
            v = int(v)
        out[k] = v
    return out


def upsert(cur, table, rows, key):
    if not rows:
        return
    # grava só as colunas que existem no banco (o script pode chegar antes da migração)
    cur.execute("select column_name from information_schema.columns "
                "where table_schema = 'public' and table_name = %s", (table,))
    existentes = {r[0] for r in cur.fetchall()}
    cols = [c for c in rows[0].keys() if c in existentes]
    faltam = [c for c in rows[0].keys() if c not in existentes]
    if faltam:
        log(f"  aviso: {table} sem as colunas {', '.join(faltam)} no banco (aplicar a migração mais recente)")
    collist = ", ".join(cols)
    ph = ", ".join(["%s"] * len(cols))
    upd = ", ".join(f"{c} = excluded.{c}" for c in cols if c not in key)
    sql = (f"insert into public.{table} ({collist}) values ({ph}) "
           f"on conflict ({', '.join(key)}) do update set {upd}")
    cur.executemany(sql, [tuple(r[c] for c in cols) for r in rows])


def grava_banco(conn, run, precos, fund, opc, hist):
    from psycopg.types.json import Jsonb
    with conn.transaction():
        with conn.cursor() as cur:
            cur.execute("insert into public.scan_runs (n_fonte, n_universo, n_buscados, mercado, obs) "
                        "values (%s, %s, %s, %s, %s) returning id",
                        (run["n_fonte"], run["n_universo"], run["n_buscados"], Jsonb(run["mercado"]), run.get("obs")))
            run_id = cur.fetchone()[0]
            for r in precos:
                r["run_id"] = run_id
            cur.execute("select 1 from information_schema.columns where table_schema = 'public' "
                        "and table_name = 'precos' and column_name = 'mercado'")
            if cur.fetchone() and run.get("mercados"):
                # só apaga os mercados desta rodada (rodar só a B3 não apaga os EUA)
                cur.execute("delete from public.precos where mercado = any(%s)", (list(run["mercados"]),))
            else:
                cur.execute("delete from public.precos")
            upsert(cur, "precos", precos, ["ticker"])
            upsert(cur, "fundamentos", fund, ["ticker"])
            upsert(cur, "opcoes", opc, ["ticker"])
            upsert(cur, "iv_hist", hist, ["data", "ticker"])
            # mantém só 30 execuções no histórico de runs
            cur.execute("delete from public.scan_runs where id not in "
                        "(select id from public.scan_runs order by executed_at desc limit 30)")
    return run_id


def grava_csv(pasta, nome, rows):
    import csv
    os.makedirs(pasta, exist_ok=True)
    caminho = os.path.join(pasta, f"{nome}.csv")
    if not rows:
        open(caminho, "w").close()
        return caminho
    with open(caminho, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    return caminho


def conecta(url):
    import psycopg
    return psycopg.connect(url, autocommit=True, prepare_threshold=None, connect_timeout=20)



# ----------------------------------------------------------------------------
# cache do dia (permite retomar uma execução interrompida)
# ----------------------------------------------------------------------------
CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "saida", "cache_" + dt.date.today().isoformat())


def cache_get(kind, t):
    import json
    p = os.path.join(CACHE_DIR, f"{kind}_{t}.json")
    if not os.path.exists(p):
        return None
    try:
        d = json.load(open(p, encoding="utf-8"))
    except Exception:
        return None
    for k in ("UltBalanco", "ProxBalanco", "Vencimento"):
        if isinstance(d.get(k), str):
            try:
                d[k] = dt.date.fromisoformat(d[k][:10])
            except ValueError:
                pass
    return d


def cache_put(kind, t, d):
    import json
    os.makedirs(CACHE_DIR, exist_ok=True)
    with open(os.path.join(CACHE_DIR, f"{kind}_{t}.json"), "w", encoding="utf-8") as fh:
        json.dump(d, fh, default=str)

# ----------------------------------------------------------------------------
# main
# ----------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description="Triagem Minervini — EUA e B3 (ações e ETFs)")
    ap.add_argument("--demo", action="store_true", help="dados sintéticos, sem internet")
    ap.add_argument("--max", type=int, default=0, help="limita o nº de tickers (teste)")
    ap.add_argument("--skip-fund", action="store_true")
    ap.add_argument("--skip-opcoes", action="store_true")
    ap.add_argument("--dry-run", action="store_true", help="não grava no banco; salva CSVs em ./saida")
    ap.add_argument("--db", default=None, help="connection string (padrão: DATABASE_URL do .env)")
    ap.add_argument("--universo-csv", default="universo_manual.csv",
                    help="CSV alternativo com colunas symbol,name,sector,industry,marketCap,lastsale,volume")
    ap.add_argument("--pausa", type=float, default=0.35, help="pausa entre tickers (s) nas buscas por ticker")
    ap.add_argument("--mercados", default="us,br",
                    help="mercados da rodada: us, br ou us,br (padrão). Só os mercados da rodada são substituídos no banco")
    ap.add_argument("--sem-etf", action="store_true", help="não inclui ETFs (também: param ETF_Incluir = 0)")
    args = ap.parse_args()
    mercados = [m.strip().upper() for m in args.mercados.split(",") if m.strip()]
    if not set(mercados) <= {"US", "BR"}:
        log("ERRO: --mercados aceita us, br ou us,br")
        sys.exit(1)

    try:
        from dotenv import load_dotenv
        load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))
    except ImportError:
        pass
    if not args.demo and not args.skip_fund and not os.environ.get("SEC_USER_AGENT", "").strip():
        log("aviso: SEC_USER_AGENT ausente no .env — receita/margens só pelo Yahoo (~5 trimestres); "
            "Código 33 e aceleração de receita ficarão sem dado na maioria das ações")
    url = args.db or os.environ.get("DATABASE_URL")
    if not args.dry_run and not url:
        log("ERRO: defina DATABASE_URL no arquivo .env (ou use --dry-run).")
        sys.exit(1)

    t0 = time.time()
    conn = None if args.dry_run else conecta(url)
    params = read_params(conn)
    if conn is not None:
        # a busca leva de 20 min a horas (PC pode hibernar); a conexão ociosa cai.
        # Fecha aqui e reabre só na hora de gravar.
        conn.close()
        conn = None
    log("Parâmetros: " + ", ".join(f"{k}={v:g}" if isinstance(v, (int, float)) else f"{k}={v}" for k, v in params.items()))
    rnd = random.Random(1)

    # ---------- universo + preços
    incluir_etf = (not args.sem_etf) and float(params.get("ETF_Incluir", 1)) >= 1
    if args.demo:
        mercados = ["US"]
        uni, frames = demo_data(params)
        log(f"DEMO: {len(uni)} tickers sintéticos")
    else:
        import pandas as pd
        partes = []
        if "US" in mercados:
            csv_manual = args.universo_csv if os.path.exists(args.universo_csv) else None
            partes.append(fetch_universo_nasdaq(params, manual_csv=csv_manual))
            if incluir_etf:
                try:
                    partes.append(fetch_etf_us(params))
                except Exception as e:
                    log(f"aviso: lista de ETFs dos EUA falhou ({str(e)[:80]}) — seguindo sem ETFs dos EUA")
        if "BR" in mercados:
            csv_b3 = os.path.join(os.path.dirname(os.path.abspath(__file__)), "universo_b3.csv")
            try:
                partes.append(fetch_universo_b3(params, incluir_etf, csv_b3 if os.path.exists(csv_b3) else None))
            except Exception as e:
                log(f"aviso: lista da B3 falhou ({str(e)[:80]}) — B3 fica de fora desta rodada")
                mercados = [m for m in mercados if m != "BR"]
        uni = pd.concat([x for x in partes if len(x)], ignore_index=True).drop_duplicates("symbol")
        if args.max:
            # --max N: as N maiores de cada mercado (ETFs não têm market cap → entram depois das ações)
            # ações: as N maiores por market cap; ETFs (sem market cap): os N primeiros da lista
            uni = (uni.sort_values(["mercado", "tipo", "mcap"], ascending=[True, True, False], na_position="last", kind="stable")
                   .groupby(["mercado", "tipo"], group_keys=False).head(args.max).reset_index(drop=True))
            log(f"--max: usando {len(uni)} tickers (até {args.max} ações e {args.max} ETFs de cada mercado)")
        ysyms = uni["ysym"].tolist()
        idx_br = list(INDICES_BR) if "BR" in mercados else []
        log(f"Baixando preços de {len(ysyms)} tickers + índices...")
        frames = download_precos(ysyms + INDICES + idx_br)
    meta = {r.ysym: r for r in uni.itertuples(index=False)}

    # ---------- métricas
    rows = []
    idx_todos = set(INDICES) | set(INDICES_BR)
    for ys, df in frames.items():
        mt = meta.get(ys)
        if ys in idx_todos and mt is None:   # índice puro (^BVSP); SPY/QQQ/IWM/BOVA11 também são ETFs do universo
            continue
        if mt is None:
            continue
        mkt = getattr(mt, "mercado", "US")
        adv_min = float(params["ADVMin_BR_M"] if mkt == "BR" else params["ADVMin_M"])
        if getattr(mt, "tipo", "acao") == "etf" and serie_suspeita(df):
            continue
        m = metricas(mt.symbol, df, params)
        if m is None or m["ADV_M"] is None or m["ADV_M"] < adv_min:
            continue
        m["Mercado"], m["Tipo"], m["_ysym"] = mkt, getattr(mt, "tipo", "acao"), ys
        m["Nome"] = getattr(mt, "name", "") or ""
        m["Setor"] = getattr(mt, "sector", "") or ""
        m["Industria"] = getattr(mt, "industry", "") or ""
        mc = to_float(getattr(mt, "mcap", None))
        m["MarketCap_M"] = (mc / 1e6) if mc else None
        rows.append(m)
    for mk in mercados:
        n_a = sum(1 for r in rows if r["Mercado"] == mk and r["Tipo"] == "acao")
        n_e = sum(1 for r in rows if r["Mercado"] == mk and r["Tipo"] == "etf")
        log(f"Universo {mk} após liquidez: {n_a} ações + {n_e} ETFs")
    if not rows:
        log("Nada a gravar.")
        sys.exit(0)
    # RS (A): percentil por mercado, só entre ações. ETF é encaixado na distribuição das ações
    # do seu mercado, sem mudar o RS delas. Moedas diferentes → nunca misturar EUA e B3.
    import bisect
    for mk in mercados:
        acoes = sorted([r for r in rows if r["Mercado"] == mk and r["Tipo"] == "acao" and r["RS_bruto"] is not None],
                       key=lambda r: r["RS_bruto"])
        nv = len(acoes)
        if nv == 0:
            continue
        for i, r in enumerate(acoes):
            r["RS_pct"] = max(1, min(99, int(round(99 * (i + 1) / nv))))
        base = [r["RS_bruto"] for r in acoes]
        for r in rows:
            if r["Mercado"] == mk and r["Tipo"] == "etf" and r["RS_bruto"] is not None:
                pos = bisect.bisect_right(base, r["RS_bruto"])
                r["RS_pct"] = max(1, min(99, int(round(99 * pos / nv))))
    for r in rows:
        r.setdefault("RS_pct", None)
        r["TT_script"] = "S" if busca_detalhes(r, params) else "N"
    rows.sort(key=lambda r: (-(r["RS_pct"] or 0), r["Ticker"]))
    rows = rows[:MAX_UNIVERSO]
    # MaxBusca vale por mercado (o RS da B3 não compete com o dos EUA)
    aprov = [r for mk in ("US", "BR") for r in
             [x for x in rows if x["TT_script"] == "S" and x.get("Mercado", "US") == mk][: int(params["MaxBusca"])]]
    log(f"Em tendência (EUA: TT 8/8 com RS >= {params['RS_MinBusca']:g}; B3: "
        f"{'T-long' if float(params.get('BR_Tendencia', 0)) >= 1 else 'TT 8/8'}): {len(aprov)} (fundamentos e opções serão buscados)")
    aprov_fund = [r for r in aprov if r.get("Tipo", "acao") == "acao"]       # ETF não tem fundamentos
    aprov_opc = [r for r in aprov if r.get("Mercado", "US") == "US"]          # B3: sem fonte gratuita de opções

    # ---------- fundamentos
    fund_rows = []
    if not args.skip_fund:
        for i, r in enumerate(aprov_fund, 1):
            f = cache_get("fund", r["Ticker"]) if not args.demo else None
            if f is None:
                f = demo_fund(r["Ticker"], r["Fech"], rnd) if args.demo else \
                    fundamentos(r["Ticker"], r["Fech"], ysym=r.get("_ysym"), usa_sec=(r.get("Mercado", "US") == "US"))
                cache_put("fund", r["Ticker"], f)
                if not args.demo:
                    time.sleep(args.pausa)
            fund_rows.append(f)
            if i % 25 == 0:
                log(f"  fundamentos: {i}/{len(aprov_fund)}")
        log(f"Fundamentos: {len(fund_rows)}")

    # ---------- opções
    opc_rows = []
    # Opcoes_Usar = 0 (padrão desde 06/12): opções fora do sistema, não busca cadeias (triagem mais rápida)
    if not args.skip_opcoes and float(params.get("Opcoes_Usar", 0)) >= 1:
        for i, r in enumerate(aprov_opc, 1):
            o = cache_get("opc", r["Ticker"]) if not args.demo else None
            if o is None:
                if args.demo:
                    o = demo_opc(r["Ticker"], r["Fech"], r["HV20"] or 0.3, params, rnd)
                else:
                    o = analisa_opcoes(r["Ticker"], r["Fech"], r["HV20"], params,
                                       assetclass="etf" if r.get("Tipo") == "etf" else "stocks")
                    time.sleep(args.pausa)
                cache_put("opc", r["Ticker"], o)
            opc_rows.append(o)
            if i % 25 == 0:
                log(f"  opções: {i}/{len(aprov_opc)}")
        log(f"Opções: {len(opc_rows)}")

    # ---------- mercado
    def pct_tt(mk):
        a = [r for r in rows if r["Mercado"] == mk and r["Tipo"] == "acao"]
        return (sum(1 for r in a if trend_template(r, params)) / len(a)) if a else None
    # pct_tt7 = só ações dos EUA (mantém o termômetro como era); pct_tt7_br = só ações da B3
    mercado = {"pct_tt7": pct_tt("US"), "pct_tt7_br": pct_tt("BR"), "mercados": mercados}
    for ys in INDICES + list(INDICES_BR):
        if ys in frames:
            m = metricas(ys, frames[ys], params)
            if m:
                mercado[INDICES_BR.get(ys, ys)] = {k.lower(): nz(m[k], 4)
                                                   for k in ("Fech", "MM50", "MM200", "Max52s", "Ret3m", "Ret12m")}
    if mercado["pct_tt7"] is None:
        mercado.pop("pct_tt7")
    run = {"n_fonte": int(len(uni)), "n_universo": len(rows), "n_buscados": len(aprov), "mercado": mercado,
           "mercados": mercados, "obs": "demo" if args.demo else None}

    buscados = {r["Ticker"] for r in aprov}
    precos_db = [dict(para_db(r, COLS_PRECOS), buscado=(r["Ticker"] in buscados)) for r in rows]
    fund_db = [para_db(f, COLS_FUND) for f in fund_rows]
    opc_db = [para_db(o, COLS_OPC) for o in opc_rows]
    hoje = dt.date.today()
    hist_db = [{"data": hoje, "ticker": o["Ticker"], "atm_iv": nz(o.get("ATM_IV"), 4),
                "hv20": nz(o.get("HV20"), 4), "vencimento": o.get("Vencimento")}
               for o in opc_rows if o.get("ATM_IV")]

    if args.dry_run:
        pasta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "saida")
        for nome, data in (("precos", precos_db), ("fundamentos", fund_db), ("opcoes", opc_db), ("iv_hist", hist_db)):
            log(f"  CSV: {grava_csv(pasta, nome, data)} ({len(data)} linhas)")
        import json as _json
        with open(os.path.join(pasta, "run.json"), "w", encoding="utf-8") as fh:
            _json.dump({k: run[k] for k in ("n_fonte", "n_universo", "n_buscados", "mercado")}, fh)
        log(f"Mercado: {mercado}")
    else:
        conn = conecta(url)
        run_id = grava_banco(conn, run, precos_db, fund_db, opc_db, hist_db)
        conn.close()
        log(f"Gravado no banco (execução #{run_id}).")
    log(f"Tempo total: {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
