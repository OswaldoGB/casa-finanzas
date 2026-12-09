import { formatUSD } from "@/lib/format";
import type { getPersonStatement } from "./statement-actions";
import type { StatementLine } from "./statement";

export type PersonStatement = Awaited<ReturnType<typeof getPersonStatement>>;
export const statementLabel = {
  principal: "Préstamo",
  repayment: "Abono",
  writeOff: "Incobrable",
} satisfies Record<StatementLine["kind"], string>;

export function statementEntry(line: StatementLine) {
  return `${line.date} · ${line.direction === "lent" ? "Me debe" : "Le debo"} · ${statementLabel[line.kind]}`;
}

export function renderStatement(
  report: PersonStatement,
  privateDetails: boolean,
) {
  const pages: HTMLCanvasElement[] = [];
  const width = 1120;
  const height = 1584;
  const margin = 72;
  let ctx: CanvasRenderingContext2D;
  let y = 0;

  function write(
    text: string,
    size: number,
    color: string,
    weight = 400,
    x = margin,
  ) {
    ctx.font = `${weight} ${size}px Arial, sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, width - x - margin);
  }

  function newPage() {
    const page = document.createElement("canvas");
    page.width = width;
    page.height = height;
    const context = page.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la imagen.");
    ctx = context;
    pages.push(page);
    ctx.fillStyle = "#f7f8fb";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#242044";
    ctx.fillRect(0, 0, width, 240);
    y = 72;
    write("CASA & FINANZAS  /  ESTADO DE CUENTA", 22, "#c9c3ff", 700);
    y = 138;
    write(report.name, 48, "#ffffff", 700);
    y = 196;
    write(
      report.from
        ? `${report.from} al ${report.to}`
        : `Al cierre del ${report.to}`,
      25,
      "#e4e0ff",
    );
    y = height - 56;
    write(
      `Calculado con los registros actuales · Página ${pages.length}`,
      20,
      "#535b70",
    );
    y = 309;
  }

  function textBlock(text: string, size: number, color: string, weight = 400) {
    while (text.length) {
      if (y > 1440) newPage();
      ctx!.font = `${weight} ${size}px Arial, sans-serif`;
      let end = text.length;
      while (
        end > 1 &&
        ctx!.measureText(text.slice(0, end)).width > width - 2 * margin
      )
        end--;
      const boundary = text.lastIndexOf(" ", end);
      if (end < text.length && boundary > 0) end = boundary;
      write(text.slice(0, end), size, color, weight);
      text = text.slice(end).trimStart();
      y += size + 15;
    }
  }

  newPage();
  write(
    `Por cobrar  ${formatUSD(report.closing.lent / 100)}`,
    33,
    "#242044",
    700,
  );
  write(
    `Por pagar  ${formatUSD(report.closing.borrowed / 100)}`,
    33,
    "#242044",
    700,
    600,
  );
  y += 56;
  if (report.from) {
    textBlock(
      `Saldo inicial: ${formatUSD(report.opening.lent / 100)} por cobrar · ${formatUSD(report.opening.borrowed / 100)} por pagar`,
      23,
      "#535b70",
    );
  }
  y += 24;

  if (report.entries.length === 0)
    textBlock("Sin movimientos en el período.", 26, "#535b70");
  for (const line of report.entries) {
    if (y > 1320) newPage();
    textBlock(statementEntry(line), 21, "#535b70", 700);
    textBlock(`${formatUSD(line.amount)} · ${line.label}`, 29, "#242044", 700);
    if (line.due) textBlock(`Pago esperado: ${line.due}`, 22, "#535b70");
    for (const item of line.items ?? []) textBlock(item, 22, "#535b70");
    if (privateDetails && line.account) textBlock(line.account, 22, "#535b70");
    if (privateDetails && line.note)
      textBlock(line.note.replace(/\s+/g, " "), 22, "#535b70");
    y += 24;
  }
  return pages;
}
