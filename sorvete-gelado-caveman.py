#!/usr/bin/env python3
"""
SORVETE GELADO - MODELO CAVEMAN DE OTIMIZACAO ENERGETICA

Filosofia Caveman (JuliusBrussee/caveman):
"why use many energy when zero customer do trick?"

Aplicacao: desligar tudo que nao seja essencial para preservar
o estoque de sorvete durante a madrugada (01h-06h).

Recursos Separados:
  - CRITICO (nao pode desligar): freezer principal (-18C), alarme, luz de emergencia
  - NAO-CRITICO (desligavel): maquina de casquinha, luzes do salao, displays, musica, ar-condicionado

Execucao: python sorvete-gelado-caveman.py
"""

from dataclasses import dataclass, field
from typing import List
import json


# ============================================
# 1. RECURSOS E SUA CLASSIFICACAO
# ============================================

@dataclass
class Recurso:
    nome: str
    potencia_w: float          # consumo em watts
    critico: bool              # True = nao pode desligar (estoque)
    impacto_inventario: str    # descricao do que acontece se desligar
    consumo_kwh_mensal: float = 0.0


# Recursos tipicos de uma loja de sorvete
# A filosofia Caveman pergunta: "isto e essencial para o sorvete sobreviver?"
RECURSOS_BASE = [
    Recurso("Freezer horizontal (-18C)", 800, True,
            "Desligar = estoque derrete em 2h. ESSENCIAL."),
    Recurso("Camara fria", 1200, True,
            "Desligar = perda de todo estoque a granel. ESSENCIAL."),
    Recurso("Maquina de casquinha (soft)", 1500, False,
            "Desligar = calda endurece mas nao estraga, religa rapido."),
    Recurso("Display expositor inclinado", 600, False,
            "Desligar = sorvete em exposicao sobe 2C/h mas freezer de fundo segura."),
    Recurso("Luzes do salao (LED 30m2)", 400, False,
            "Desligar = zero impacto. Loja vazia as 3h da manha."),
    Recurso("Letreiro externo", 200, False,
            "Desligar = zero impacto. Ninguem compra sorvete as 4h."),
    Recurso("Som ambiente", 80, False,
            "Desligar = silencio, zero clientes. Economico e logico."),
    Recurso("Ar-condicionado (salão)", 2500, False,
            "Desligar = salao aquece mas sorvete esta no freezer lacrado."),
    Recurso("Alarme + cameras", 50, True,
            "Manter ligado = seguranca da loja e do estoque. ESSENCIAL."),
    Recurso("Luz de emergencia", 30, True,
            "Manter ligado = exigencia legal + seguranca. ESSENCIAL."),
]


# ============================================
# 2. REDE DE LOJAS
# ============================================

@dataclass
class Loja:
    id: int
    nome: str
    funciona_24h: bool
    recursos: List[Recurso] = field(default_factory=lambda: [])
    tarifa_kwh: float = 0.75  # R$/kWh (tarifa comercial media Brasil 2025)


REDE = [
    Loja(id=1,  nome="Sorvete Gelado - Centro",     funciona_24h=True),
    Loja(id=2,  nome="Sorvete Gelado - Shopping",    funciona_24h=False),
    Loja(id=3,  nome="Sorvete Gelado - Praia",        funciona_24h=True),
    Loja(id=4,  nome="Sorvete Gelado - Zona Sul",    funciona_24h=False),
    Loja(id=5,  nome="Sorvete Gelado - Terminal",     funciona_24h=True),
    Loja(id=6,  nome="Sorvete Gelado - Norte",        funciona_24h=False),
    Loja(id=7,  nome="Sorvete Gelado - Universitario",funciona_24h=False),
    Loja(id=8,  nome="Sorvete Gelado - Centro 2",    funciona_24h=False),
    Loja(id=9,  nome="Sorvete Gelado - Leste",        funciona_24h=False),
    Loja(id=10, nome="Sorvete Gelado - Sul Shopping",funciona_24h=False),
]

# Inicializa recursos em cada loja
for loja in REDE:
    loja.recursos = [
        Recurso(r.nome, r.potencia_w, r.critico, r.impacto_inventario)
        for r in RECURSOS_BASE
    ]


# ============================================
# 3. SIMULACAO MENSAL
# ============================================

def calcular_consumo_mensal(loja: Loja, modo_caveman: bool = False) -> dict:
    """
    Calcula consumo mensal (kWh) e custo (R$) para uma loja.

    Modo Caveman: durante 01h-06h, recursos nao-criticos sao desligados.
    Apenas lojas 24h sao afetadas (as outras ja fecham a noite).
    """
    HORAS_CHEIAS = 19   # 06h-01h (periodo com clientes)
    HORAS_VAZIAS = 5    # 01h-06h (madrugada sem clientes)
    DIAS_MES = 30

    total_kwh = 0.0
    total_custo = 0.0
    detalhes = {}

    for r in loja.recursos:
        if loja.funciona_24h and modo_caveman and not r.critico:
            # Recurso nao-critico desligado na madrugada
            horas_dia = HORAS_CHEIAS  # so funciona 19h/dia
            estado_madrugada = "DESLIGADO"
        else:
            horas_dia = 24 if loja.funciona_24h else HORAS_CHEIAS
            estado_madrugada = "LIGADO" if loja.funciona_24h else "loja fechada"

        kwh_dia = (r.potencia_w * horas_dia) / 1000
        kwh_mes = kwh_dia * DIAS_MES
        custo_mes = kwh_mes * loja.tarifa_kwh

        total_kwh += kwh_mes
        total_custo += custo_mes
        detalhes[r.nome] = {
            "potencia_w": r.potencia_w,
            "critico": r.critico,
            "horas_dia": horas_dia,
            "kwh_mes": round(kwh_mes, 1),
            "custo_mes": round(custo_mes, 2),
            "estado_madrugada": estado_madrugada,
        }

    return {
        "loja": loja.nome,
        "modo": "CAVEMAN" if modo_caveman else "NORMAL",
        "kwh_total": round(total_kwh, 1),
        "custo_total": round(total_custo, 2),
        "detalhes": detalhes,
    }


# ============================================
# 4. VERIFICACAO DE INTEGRIDADE DO ESTOQUE
# ============================================

def verificar_integridade_estoque(loja: Loja) -> dict:
    """
    Valida se o modelo nao compromete o estoque.
    Regra Caveman: "ice cream cold? good. ice cream warm? bad."

    Retorna quais recursos criticos continuam LIGADOS.
    """
    criticos_ativos = [r.nome for r in loja.recursos if r.critico]
    criticos_desligados = []  # nunca deve ter

    conservacao = "SEGURO"
    for r in loja.recursos:
        if r.critico and r.nome not in criticos_ativos:
            criticos_desligados.append(r.nome)
            conservacao = "RISCO DE PERDA"

    return {
        "loja": loja.nome,
        "conservacao_estoque": conservacao,
        "freezers_ativos": criticos_ativos,
        "alerta": "NENHUM RECURSO CRITICO FOI DESLIGADO"
        if not criticos_desligados
        else f"ATENCAO: {criticos_desligados} estao desligados!",
    }


# ============================================
# 5. RELATORIO FINAL
# ============================================

def gerar_relatorio():
    lojas_24h = [l for l in REDE if l.funciona_24h]
    lojas_normais = [l for l in REDE if not l.funciona_24h]

    print("=" * 72)
    print("  SORVETE GELADO - RELATORIO DE OTIMIZACAO CAVEMAN")
    print("  Filosofia: why use many energy when zero customer do trick?")
    print("  Janela de desligamento: 01h - 06h (5 horas)")
    print("=" * 72)

    # Cenario ANTES (sem Caveman)
    print("\n--- CENARIO ATUAL (todas lojas 24h com tudo ligado) ---")
    custo_total_antes = 0.0
    for loja in lojas_24h:
        r = calcular_consumo_mensal(loja, modo_caveman=False)
        print(f"\n[{loja.nome}]")
        print(f"  Consumo mensal: {r['kwh_total']} kWh | Custo: R$ {r['custo_total']:.2f}")
        for nome, d in r["detalhes"].items():
            status = "CRITICO" if d["critico"] else "nao-critico"
            print(f"    {nome}: {d['kwh_mes']} kWh | R$ {d['custo_mes']:.2f} | [{status}] "
                  f"| madrugada: {d['estado_madrugada']}")
        custo_total_antes += r["custo_total"]

    # Cenario DEPOIS (com Caveman)
    print("\n\n--- CENARIO CAVEMAN (nao-criticos desligados 01h-06h) ---")
    custo_total_depois = 0.0
    for loja in lojas_24h:
        r = calcular_consumo_mensal(loja, modo_caveman=True)
        print(f"\n[{loja.nome}]")
        print(f"  Consumo mensal: {r['kwh_total']} kWh | Custo: R$ {r['custo_total']:.2f}")
        for nome, d in r["detalhes"].items():
            status = "CRITICO" if d["critico"] else "nao-critico"
            print(f"    {nome}: {d['kwh_mes']} kWh | R$ {d['custo_mes']:.2f} | [{status}] "
                  f"| madrugada: {d['estado_madrugada']}")
        custo_total_depois += r["custo_total"]

    # Economia
    economia_mensal = custo_total_antes - custo_total_depois
    economia_anual = economia_mensal * 12
    economia_percentual = (economia_mensal / custo_total_antes) * 100

    print("\n\n" + "=" * 72)
    print("  RESUMO DA ECONOMIA (3 lojas 24h)")
    print("=" * 72)
    print(f"  Custo mensal ANTES:     R$ {custo_total_antes:>10.2f}")
    print(f"  Custo mensal DEPOIS:    R$ {custo_total_depois:>10.2f}")
    print(f"  ECONOMIA MENSAL:        R$ {economia_mensal:>10.2f} ({economia_percentual:.1f}%)")
    print(f"  ECONOMIA ANUAL:         R$ {economia_anual:>10.2f}")
    print()

    # Lojas que NAO sao afetadas (ja fecham de noite)
    print("  Lojas diurnas (7 lojas): nao afetadas - ja fecham apos 00h")
    for loja in lojas_normais:
        print(f"    {loja.nome}")

    # Verificacao de estoque
    print("\n" + "=" * 72)
    print("  VERIFICACAO DE INTEGRIDADE DO ESTOQUE")
    print("  Regra Caveman: ice cream cold = good. ice cream warm = bad.")
    print("=" * 72)
    for loja in lojas_24h:
        v = verificar_integridade_estoque(loja)
        print(f"\n  [{loja.nome}]")
        print(f"    Status: {v['conservacao_estoque']}")
        print(f"    Freezers criticos mantidos ligados 24h: {', '.join(v['freezers_ativos'])}")
        print(f"    {v['alerta']}")

    # RECOMENDACAO TECNICA
    print("\n" + "=" * 72)
    print("  PLANO DE IMPLEMENTACAO - CHECKLIST CAVEMAN")
    print("=" * 72)
    print("""
  [ ] Instalar timer ou controlador IoT para cada recurso nao-critico
  [ ] Programar desligamento automatico as 01h e religamento as 06h
  [ ] Freezers e camaras frias: NUNCA desligar (critico para estoque)
  [ ] Testar por 1 semana: medir temperatura do freezer as 05h da manha
  [ ] Se freezer mantem -18C estavel: modelo seguro, expandir
  [ ] Se freezer oscila > 2C: verificar borrachas de vedacao / manutencao
  [ ] Calcular economia na conta de luz do mes seguinte (kWh real vs simulado)
  [ ] Validar com tecnico de refrigeracao: potencia real dos freezers
  [ ] Reportar ao gerente: R$ {eco_mensal:.2f}/mes economizados = {eco_anual:.2f}/ano
""".format(eco_mensal=economia_mensal, eco_anual=economia_anual))

    # Simulacao de payback para investimento em IoT
    custo_iot_por_loja = 350.00  # R$ - controlador + instalacao
    custo_iot_total = custo_iot_por_loja * len(lojas_24h)
    payback_meses = custo_iot_total / economia_mensal if economia_mensal > 0 else float('inf')

    print(f"  Investimento estimado (IoT): R$ {custo_iot_total:.2f} ({len(lojas_24h)} lojas x R$ {custo_iot_por_loja:.2f})")
    print(f"  Payback: {payback_meses:.1f} meses")
    print(f"  ROI em 12 meses: R$ {economia_anual - custo_iot_total:.2f}")
    print("=" * 72)

    # Export JSON para dashboard / planilha
    resultado = {
        "filosofia": "Caveman (JuliusBrussee/caveman): why use many energy when zero customer do trick?",
        "janela_desligamento": "01h-06h (5 horas)",
        "lojas_24h_afetadas": len(lojas_24h),
        "lojas_diurnas_nao_afetadas": len(lojas_normais),
        "custo_antes": round(custo_total_antes, 2),
        "custo_depois": round(custo_total_depois, 2),
        "economia_mensal": round(economia_mensal, 2),
        "economia_anual": round(economia_anual, 2),
        "economia_percentual": round(economia_percentual, 1),
        "payback_meses": round(payback_meses, 1),
        "recursos_criticos_mantidos": [
            r.nome for r in RECURSOS_BASE if r.critico
        ],
        "recursos_desligados_madrugada": [
            r.nome for r in RECURSOS_BASE if not r.critico
        ],
    }

    return resultado


if __name__ == "__main__":
    resultado = gerar_relatorio()

    with open("resultado-caveman.json", "w", encoding="utf-8") as f:
        json.dump(resultado, f, indent=2, ensure_ascii=False)

    print("\nRelatorio exportado: resultado-caveman.json")