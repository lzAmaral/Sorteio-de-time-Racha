import { describe, expect, it } from "vitest";
import { buildPixCode, checkPixKey, isPixCodeIntact, PixError } from "../src/pix";
import type { PixCodeInput, PixErrorCode, PixKeyType } from "../src/pix";

/**
 * Exemplos oficiais do Banco Central, copiados dos PDFs:
 * - MPI: Manual de Padrões para Iniciação do Pix 2.11.0 (18/12/2026)
 *   https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Regulamento_Pix/II_ManualdePadroesparaIniciacaodoPix.pdf
 * - BR Code: Manual do BR Code 2.0.1
 *   https://www.bcb.gov.br/content/estabilidadefinanceira/spb_docs/ManualBRCode.pdf
 */
const OFFICIAL = {
  "MPI 2.6.3, estático sem valor":
    "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D",
  "MPI 2.7.2, dinâmico":
    "00020101021226700014br.gov.bcb.pix2548pix.example.com/8b3da2f39a4140d1a91abd93113bd4415204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***630464E4",
  "MPI 2.8.5, composto só com recorrência":
    "00020126180014br.gov.bcb.pix5204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***80740014br.gov.bcb.pix2552pix.example.com/rec/2353c790eefb11eaadc10242ac1200026304F2DA",
  "MPI 2.8.5, composto com chave e valor":
    "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865406100.505802BR5913Fulano de Tal6008BRASILIA62070503***80740014br.gov.bcb.pix2552pix.example.com/rec/2353c790eefb11eaadc10242ac12000263042875",
  "BR Code 2.2, vários arranjos":
    "00020104141234567890123426580014BR.GOV.BCB.PIX0136123e4567-e12b-12d1-a456-42665544000027300012BR.COM.OUTRO011001234567895204000053039865406123.455802BR5917NOME DO RECEBEDOR6008BRASILIA61087007490062190515RP12345678-201980390012BR.COM.OUTRO01190123.ABCD.3456.WXYZ6304AD38",
};
const OFFICIAL_STATIC = OFFICIAL["MPI 2.6.3, estático sem valor"];

/** Chaves de exemplo do MPI, seção 2.5.1. */
const RANDOM_KEY = "123e4567-e12b-12d1-a456-426655440000";
const PHONE_KEY = "+5561912345678";
const EMAIL_KEY = "fulano_da_silva.recebedor@example.com";
const CNPJ_KEY = "00038166000105";
const ALPHA_CNPJ_KEY = "12ABC34501DE35";
/** CPF fictício: 123456789 com os dígitos verificadores certos. */
const CPF_KEY = "12345678909";

function build(overrides: Partial<PixCodeInput> = {}): string {
  return buildPixCode({
    key: RANDOM_KEY,
    name: "Fulano de Tal",
    city: "BRASILIA",
    amountCents: 12_000,
    ...overrides,
  });
}

function errorCode(overrides: Partial<PixCodeInput>): PixErrorCode {
  try {
    build(overrides);
  } catch (error) {
    expect(error).toBeInstanceOf(PixError);
    expect((error as PixError).message).not.toBe("");
    return (error as PixError).code;
  }
  throw new Error("deveria ter recusado a entrada");
}

/** Leitor independente do módulo: campos da raiz, na ordem em que aparecem. */
function readFields(code: string): [id: string, value: string][] {
  const fields: [string, string][] = [];
  for (let i = 0; i < code.length; ) {
    const size = Number(code.slice(i + 2, i + 4));
    fields.push([code.slice(i, i + 2), code.slice(i + 4, i + 4 + size)]);
    i += 4 + size;
  }
  return fields;
}

function readField(code: string, id: string): string | undefined {
  return readFields(code).find(([fieldId]) => fieldId === id)?.[1];
}

describe("buildPixCode", () => {
  it("monta o exemplo estático oficial com o campo de valor a mais", () => {
    const code = build({ amountCents: 10_050 });
    const withoutCrc = OFFICIAL_STATIC.slice(0, -4);
    expect(code.slice(0, -4)).toBe(
      withoutCrc.replace("53039865802BR", "53039865406100.505802BR"),
    );
    expect(isPixCodeIntact(code)).toBe(true);
  });

  it("gera o código esperado para uma reserva, com CRC calculado fora do projeto", () => {
    // CRC conferido com binascii.crc_hqx(payload, 0xFFFF), do Python.
    expect(
      build({
        key: PHONE_KEY,
        name: "Arena São João",
        city: "São Paulo",
        txid: "RESERVA123",
      }),
    ).toBe(
      "00020126360014br.gov.bcb.pix0114+55619123456785204000053039865406120.005802BR5914Arena Sao Joao6009Sao Paulo62140510RESERVA123630485F9",
    );
  });

  it("completa o CRC com zeros à esquerda", () => {
    // CRC também conferido com o Python.
    expect(readField(build({ amountCents: 145 }), "63")).toBe("0089");
  });

  it("escreve os campos na ordem do manual", () => {
    expect(readFields(build()).map(([id]) => id)).toEqual([
      "00", "26", "52", "53", "54", "58", "59", "60", "62", "63",
    ]);
  });

  it.each([
    ["aleatória", RANDOM_KEY],
    ["telefone", PHONE_KEY],
    ["e-mail", EMAIL_KEY],
    ["CNPJ", CNPJ_KEY],
    ["CNPJ alfanumérico", ALPHA_CNPJ_KEY],
  ])("embute a chave %s no formato do manual", (_, key) => {
    const account = readField(build({ key }), "26")!;
    expect(readFields(account)).toEqual([
      ["00", "br.gov.bcb.pix"],
      ["01", key],
    ]);
  });

  it("embute a chave normalizada, não a digitada", () => {
    const code = build({ key: "123.456.789-09" });
    expect(readField(code, "26")).toBe(`0014br.gov.bcb.pix0111${CPF_KEY}`);
  });

  it("aceita e-mail de 77 caracteres, o que lota o campo 26", () => {
    const key = `${"a".repeat(65)}@example.com`;
    expect(key).toHaveLength(77);
    const code = build({ key });
    expect(readField(code, "26")).toHaveLength(99);
    expect(isPixCodeIntact(code)).toBe(true);
  });

  describe("valor", () => {
    it.each([
      [1, "0.01"],
      [10, "0.10"],
      [99, "0.99"],
      [100, "1.00"],
      [1_999, "19.99"],
      [12_000, "120.00"],
      [110_010, "1100.10"],
      [999_999_999_999, "9999999999.99"],
    ])("%d centavos vira %s", (amountCents, text) => {
      expect(readField(build({ amountCents }), "54")).toBe(text);
    });

    it("não perde centavo em nenhum valor até R$ 200,00", () => {
      for (let amountCents = 1; amountCents <= 20_000; amountCents++) {
        const [reais, cents] = readField(build({ amountCents }), "54")!.split(".");
        if (cents?.length !== 2 || Number(reais) * 100 + Number(cents) !== amountCents) {
          throw new Error(`valor errado para ${amountCents} centavos`);
        }
      }
    });

    it.each([0, -0, -100, 100.5, 0.1 + 0.2, NaN, Infinity, 1_000_000_000_000])(
      "recusa %d",
      (amountCents) => {
        expect(errorCode({ amountCents })).toBe("valor-invalido");
      },
    );
  });

  describe("nome e cidade", () => {
    it.each([
      ["Conceição & Irmãos", "Conceicao E Irmaos"],
      ["Sant’Anna D'Ávila", "Sant Anna D Avila"],
      ["  Arena   do  Zé ⚽🏆 ", "Arena do Ze"],
      ["Quadra Nº 1", "Quadra No 1"],
      ["Joa\u0303o", "Joao"],
      ["Are\u200Bna", "Arena"],
      ["Racha S/A - F.C.", "Racha S/A - F.C."],
    ])("nome %j vira %j", (name, expected) => {
      const code = build({ name });
      expect(readField(code, "59")).toBe(expected);
      expect(isPixCodeIntact(code)).toBe(true);
    });

    it("corta o nome em 25 e a cidade em 15, sem espaço sobrando no fim", () => {
      const code = build({
        name: "Associação Esportiva dos Amigos do Futebol",
        city: "São José dos Campos",
      });
      expect(readField(code, "59")).toBe("Associacao Esportiva dos");
      expect(readField(code, "60")).toBe("Sao Jose dos Ca");
      expect(isPixCodeIntact(code)).toBe(true);
    });

    it("mantém nome de 25 e cidade de 15 inteiros", () => {
      const code = build({ name: "N".repeat(25), city: "C".repeat(15) });
      expect(readField(code, "59")).toBe("N".repeat(25));
      expect(readField(code, "60")).toBe("C".repeat(15));
    });

    it("mede o limite depois de tirar os acentos", () => {
      const name = "ã".repeat(25).normalize("NFD");
      expect(readField(build({ name }), "59")).toBe("a".repeat(25));
    });

    it.each(["", "   ", "⚽", "---", "\u200B"])("recusa %j", (text) => {
      expect(errorCode({ name: text })).toBe("nome-invalido");
      expect(errorCode({ city: text })).toBe("cidade-invalida");
    });
  });

  describe("txid", () => {
    it("usa *** quando não informado", () => {
      expect(readField(build(), "62")).toBe("0503***");
    });

    it.each(["a", "Reserva123", "Z".repeat(25)])("aceita %s", (txid) => {
      const size = String(txid.length).padStart(2, "0");
      expect(readField(build({ txid }), "62")).toBe(`05${size}${txid}`);
    });

    it.each(["", "***", "reserva-1", "reserva 1", "ação", "a\n", "Z".repeat(26), RANDOM_KEY])(
      "recusa %j em vez de alterar",
      (txid) => {
        expect(errorCode({ txid })).toBe("txid-invalido");
      },
    );
  });

  it("recusa chave inválida com o code do tipo", () => {
    expect(errorCode({ key: "61912345678" })).toBe("chave-ambigua");
    expect(errorCode({ key: "qualquer coisa" })).toBe("chave-invalida");
    expect(errorCode({ key: "12345678900", keyType: "cpf" })).toBe("cpf-invalido");
  });

  it("não repete a chave digitada na mensagem de erro", () => {
    try {
      build({ key: "12345678900", keyType: "cpf" });
      expect.unreachable();
    } catch (error) {
      expect((error as PixError).message).not.toContain("12345678900");
    }
  });
});

describe("checkPixKey", () => {
  it.each<[string, PixKeyType, string]>([
    ["123.456.789-09", "cpf", CPF_KEY],
    ["00.038.166/0001-05", "cnpj", CNPJ_KEY],
    [CNPJ_KEY, "cnpj", CNPJ_KEY],
    ["12.abc.345/01de-35", "cnpj", ALPHA_CNPJ_KEY],
    [PHONE_KEY, "telefone", PHONE_KEY],
    ["+55 (61) 91234-5678", "telefone", PHONE_KEY],
    ["(61) 91234-5678", "telefone", PHONE_KEY],
    // Copiado dos contatos do iPhone: marcas invisíveis, espaço e hífen especiais.
    ["\u202A+55\u00A061\u00A091234\u20115678\u202C", "telefone", PHONE_KEY],
    [" Fulano_da_Silva.Recebedor@Example.com\n", "email", EMAIL_KEY],
    ["pix@bcb.gov.br", "email", "pix@bcb.gov.br"],
    [RANDOM_KEY.toUpperCase(), "aleatoria", RANDOM_KEY],
  ])("reconhece %j sem precisar do tipo", (key, type, normalized) => {
    expect(checkPixKey(key)).toEqual({ ok: true, type, key: normalized });
  });

  describe("11 dígitos: CPF ou celular", () => {
    // Serve como CPF (dígitos certos) e como celular (DDD 11, começa com 9).
    const BOTH = "11900000083";

    it("não adivinha o tipo", () => {
      for (const key of [BOTH, CPF_KEY, "61912345678", "119 0000 0083"]) {
        expect(checkPixKey(key)).toMatchObject({ ok: false, code: "chave-ambigua" });
      }
    });

    it("gera chaves diferentes conforme o tipo informado", () => {
      expect(checkPixKey(BOTH, "cpf")).toEqual({ ok: true, type: "cpf", key: BOTH });
      expect(checkPixKey(BOTH, "telefone")).toEqual({
        ok: true,
        type: "telefone",
        key: `+55${BOTH}`,
      });
    });
  });

  it("não confunde o DDD 55 com o código do país", () => {
    const expected = { ok: true, type: "telefone", key: "+5555912345678" };
    expect(checkPixKey("55912345678", "telefone")).toEqual(expected);
    expect(checkPixKey("5555912345678", "telefone")).toEqual(expected);
  });

  it.each([
    // Exemplos da Receita Federal, perguntas 14 e 23:
    // https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/perguntas-e-respostas/cnpj/cnpj-alfanumerico.pdf
    // (o terceiro exemplo da pergunta 23, AA345678/0003-29, não fecha a própria conta)
    "12.ABC.345/01DE-35",
    "AA345678/000A-29",
    "12.345.678/000A-08",
    "12.345.678/0001-95",
  ])("aceita o CNPJ %s", (key) => {
    const normalized = key.replace(/[./-]/g, "");
    expect(checkPixKey(key)).toEqual({ ok: true, type: "cnpj", key: normalized });
  });

  it.each<[PixKeyType, PixErrorCode, string[]]>([
    [
      "cpf",
      "cpf-invalido",
      // 12345678900 é o exemplo de formato do MPI, mas o dígito verificador não fecha.
      ["", "12345678900", "12345678919", "1234567890", "123456789090", "00000000000", "11111111111", "1234567890a", "cpf 12345678909", CNPJ_KEY],
    ],
    [
      "cnpj",
      "cnpj-invalido",
      ["", "00038166000106", "00038166000115", "0003816600010", "00000000000000", "12ABC34501DE36", "12ABC34501DE3A", "12ÁBC34501DE35", CPF_KEY],
    ],
    [
      "telefone",
      "telefone-invalido",
      // Fixo, sem DDD, DDD com zero, zero na frente e outro país.
      ["", "6131234567", "912345678", "10912345678", "061912345678", "+11987654321", "+351912345678", "+55619123456789", "61812345678", "61 91234-567a"],
    ],
    [
      "email",
      "email-invalido",
      ["", "fulano", "fulano@", "@example.com", "fulano@example", "fulano@example..com", "fulano@@example.com", "fu lano@example.com", "joão@example.com", "a&b@example.com", `${"a".repeat(66)}@example.com`],
    ],
    [
      "aleatoria",
      "chave-aleatoria-invalida",
      ["", RANDOM_KEY.slice(0, -1), `${RANDOM_KEY}0`, RANDOM_KEY.replace("e", "g"), RANDOM_KEY.replace(/-/g, "")],
    ],
  ])("recusa %s fora do formato", (type, code, keys) => {
    for (const key of keys) {
      const check = checkPixKey(key, type);
      expect(check, key).toMatchObject({ ok: false, code });
      expect(!check.ok && check.message).toBeTruthy();
    }
  });

  it("aponta o tipo quando a chave tem cara de um, mas está errada", () => {
    expect(checkPixKey("123.456.789-00")).toMatchObject({ code: "cpf-invalido" });
    expect(checkPixKey("00.038.166/0001-06")).toMatchObject({ code: "cnpj-invalido" });
    expect(checkPixKey("+55 61 1234-5678")).toMatchObject({ code: "telefone-invalido" });
    expect(checkPixKey("fulano@example")).toMatchObject({ code: "email-invalido" });
  });

  it.each(["", "   ", "abc", "912345678", "5561912345678", "123456789012345"])(
    "recusa %j sem tipo",
    (key) => {
      expect(checkPixKey(key)).toMatchObject({ ok: false, code: "chave-invalida" });
    },
  );
});

describe("isPixCodeIntact", () => {
  it.each(Object.entries(OFFICIAL))("aceita o exemplo oficial %s", (_, code) => {
    expect(isPixCodeIntact(code)).toBe(true);
  });

  it("recusa qualquer caractere trocado", () => {
    for (let i = 0; i < OFFICIAL_STATIC.length; i++) {
      const changed = OFFICIAL_STATIC[i] === "0" ? "1" : "0";
      const code = OFFICIAL_STATIC.slice(0, i) + changed + OFFICIAL_STATIC.slice(i + 1);
      expect(isPixCodeIntact(code), `posição ${i}`).toBe(false);
    }
  });

  it("recusa código cortado em qualquer ponto", () => {
    for (let size = 0; size < OFFICIAL_STATIC.length; size++) {
      expect(isPixCodeIntact(OFFICIAL_STATIC.slice(0, size)), `tamanho ${size}`).toBe(false);
    }
  });

  it("recusa sobra no fim, no começo e texto qualquer", () => {
    for (const code of [`${OFFICIAL_STATIC} `, `${OFFICIAL_STATIC}\n`, ` ${OFFICIAL_STATIC}`, "pix"]) {
      expect(isPixCodeIntact(code)).toBe(false);
    }
  });

  // Aqui o CRC está certo (calculado com o Python): só a estrutura denuncia o erro.
  it.each([
    ["tamanho interno da chave errado", "00020126580014br.gov.bcb.pix0137123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304B05D"],
    ["campo repetido", "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal5913Fulano de Tal6008BRASILIA62070503***6304B000"],
    ["sem conta Pix", "00020126550011com.example0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***630435A9"],
    ["tamanho do txid errado", "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070504***6304DA25"],
    ["CRC fora do fim", "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA6304489B62120508RESERVA1"],
    ["tamanho do nome errado", "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5912Fulano de Tal6008BRASILIA62070503***6304A5DD"],
  ])("recusa %s mesmo com CRC certo", (_, code) => {
    expect(isPixCodeIntact(code)).toBe(false);
  });
});
