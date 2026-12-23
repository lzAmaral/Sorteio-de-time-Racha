import { describe, expect, it } from "vitest";
import {
  drawTeams,
  formatWhatsApp,
  isSameName,
  placeInLine,
  playersFromAttendance,
  seededRng,
  splitReserves,
} from "../src";

const attendees = (...names: string[]) => names.map((name) => ({ name, goalkeeper: false }));

describe("playersFromAttendance", () => {
  it("mantém a ordem: quem confirmou joga, quem está na fila é reserva", () => {
    const players = playersFromAttendance({
      confirmed: attendees("Ana", "Beto"),
      waitlist: attendees("Caio", "Duda"),
    });
    const { active, reserves } = splitReserves(players);
    expect(active.map(({ name }) => name)).toEqual(["Ana", "Beto"]);
    expect(reserves.map(({ name }) => name)).toEqual(["Caio", "Duda"]);
  });

  it("marca como goleiro só quem respondeu que é", () => {
    const players = playersFromAttendance({
      confirmed: [{ name: "Ana", goalkeeper: true }, ...attendees("Beto")],
      waitlist: [{ name: "Caio", goalkeeper: true }],
    });
    expect(players.map(({ isGoalkeeper }) => isGoalkeeper)).toEqual([true, false, true]);
  });

  it("não interpreta o nome: o parser leria nota, goleiro, dia da semana e cabeçalho", () => {
    const names = ["Pedro - 2", "Goleiro", "Sábado", "Lista", "10", "Zé (g)", "*Rafa*"];
    const players = playersFromAttendance({ confirmed: attendees(...names), waitlist: [] });
    expect(players.map(({ name }) => name)).toEqual(names);
    expect(players.every(({ skill, isGoalkeeper }) => skill === 3 && !isGoalkeeper)).toBe(true);
  });

  it("usa a nota que o organizador já deu, e a do meio para quem não tem", () => {
    const notes: Record<string, number> = { Ana: 5 };
    const players = playersFromAttendance(
      { confirmed: attendees("Ana", "Beto"), waitlist: [] },
      (name) => notes[name],
    );
    expect(players.map(({ skill }) => skill)).toEqual([5, 3]);
  });

  it("dois jogadores com o mesmo nome continuam sendo dois no sorteio", () => {
    const players = playersFromAttendance({
      confirmed: attendees("João", "João", "Ana", "Beto"),
      waitlist: attendees("João"),
    });
    expect(new Set(players.map(({ id }) => id)).size).toBe(5);

    const { active, reserves } = splitReserves(players);
    const teams = drawTeams(active, { teamCount: 2, rng: seededRng(1) });
    expect(teams.flatMap((team) => team.players)).toHaveLength(4);
    // A nota nunca sai no texto do grupo.
    expect(formatWhatsApp(teams, { reserves })).not.toMatch(/nota|⭐|\b3\b(?!\.)/);
  });

  it("lista vazia não tem jogador", () => {
    expect(playersFromAttendance({ confirmed: [], waitlist: [] })).toEqual([]);
  });
});

describe("placeInLine", () => {
  it("acha a pessoa pelo nome", () => {
    expect(placeInLine(attendees("Ana", "Beto"), "Beto")).toBe(1);
  });

  it("é nulo para quem não está na fila", () => {
    expect(placeInLine(attendees("Ana"), "Beto")).toBeNull();
    expect(placeInLine([], "Beto")).toBeNull();
  });

  it("quem acabou de entrar é o último com o nome", () => {
    expect(placeInLine(attendees("João", "Ana", "João"), "João")).toBe(2);
  });

  it("não confunde com outro João que entrou depois", () => {
    expect(placeInLine(attendees("João", "Ana", "João"), "João", 0)).toBe(0);
  });

  it("continua certo quando alguém da frente sai", () => {
    // Era ["Ana", "João", "Beto", "João"], e a pessoa era a última. Saiu a Ana.
    const line = attendees("João", "Beto", "João");
    expect(placeInLine(line, "João", 3)).toBe(2);
    // Era a segunda. Saiu a Ana, e o João do fim continua sendo outro.
    expect(placeInLine(line, "João", 1)).toBe(0);
  });
});

describe("isSameName", () => {
  it.each([
    ["João", "joao"],
    [" Zé  da Silva ", "Ze da silva"],
    // O mesmo "ã" escrito em um caractere só ou em dois.
    ["Jo\u00e3o", "Joa\u0303o"],
  ])("%s e %s são o mesmo", (a, b) => {
    expect(isSameName(a, b)).toBe(true);
  });

  it.each([
    ["João", "João P."],
    ["Ana", "Anna"],
  ])("%s e %s são diferentes", (a, b) => {
    expect(isSameName(a, b)).toBe(false);
  });
});
