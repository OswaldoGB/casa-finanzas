import { formatUSD } from "@/lib/format";
import type { getPersonStatement } from "./statement-actions";
import { purchaseStatementTotals } from "./purchase-statement";
import type { StatementLine } from "./statement";

export type PersonStatement = Awaited<ReturnType<typeof getPersonStatement>>;
export const statementLabel = {
  principal: "Préstamo",
  repayment: "Abono",
  writeOff: "Incobrable",
} satisfies Record<StatementLine["kind"], string>;

export function renderStatement(
  report: PersonStatement,
  privateDetails: boolean,
) {
  const pages: HTMLCanvasElement[] = [];
  const width = 1120;
  const height = 1584;
  const margin = 72;
  let ctx!: CanvasRenderingContext2D;
  let y = 0;
  const conceptX = 232;
  const amountX = width - margin - 170;

  function write(
    text: string,
    size: number,
    color: string,
    weight = 400,
    x = margin,
    maxWidth = width - x - margin,
  ) {
    ctx.font = `${weight} ${size}px Arial, sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y, maxWidth);
  }

  function newPage() {
    const page = document.createElement("canvas");
    page.width = width;
    page.height = height;
    const context = page.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la imagen.");
    ctx = context;
    pages.push(page);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#172436";
    ctx.fillRect(margin, 50, width - margin * 2, 3);
    y = 72;
    write(report.byPaymentMethod ? "QUIPU  /  COMPRAS POR MÉTODO DE PAGO" : "QUIPU  /  ESTADO DE CUENTA", 17, "#425167", 700);
    y = 121;
    write(report.name, 36, "#172436", 700);
    y = 151;
    write(
      report.from
        ? `${report.from} al ${report.to}`
        : `Al cierre del ${report.to}`,
      19,
      "#425167",
    );
    y = 178;
    write(report.includeClosed ? "Historial completo" : "Préstamos con saldo al corte", 16, "#425167");
    y = height - 56;
    write(
      `Calculado con los registros actuales · Página ${pages.length}`,
      16,
      "#535b70",
    );
    y = 219;
    if (pages.length > 1 && showTable) tableHeader();
  }

  function tableHeader() {
    ctx.fillStyle = "#eef1f5";
    ctx.fillRect(margin, y - 20, width - margin * 2, 31);
    write("FECHA", 16, "#425167", 700, margin + 8);
    write("CONCEPTO", 16, "#425167", 700, conceptX);
    write(report.byPaymentMethod ? "IMPORTE (USD)" : "SALDO / ABONO", 16, "#425167", 700, amountX);
    y += 40;
  }

  function wrap(text: string, size: number, x: number) {
    const lines: string[] = [];
    ctx.font = `400 ${size}px Arial, sans-serif`;
    while (text.length) {
      let end = text.length;
      while (
        end > 1 &&
        ctx.measureText(text.slice(0, end)).width > width - x - margin
      )
        end--;
      const boundary = text.lastIndexOf(" ", end);
      if (end < text.length && boundary > 0) end = boundary;
      lines.push(text.slice(0, end));
      text = text.slice(end).trimStart();
    }
    return lines;
  }

  function textBlock(text: string, size: number, color: string, x = conceptX) {
    for (const line of wrap(text, size, x)) {
      if (y > 1440) newPage();
      write(line, size, color, 400, x);
      y += size + 5;
    }
  }

  let showTable = false;
  newPage();
  if (report.byPaymentMethod) {
    for (const method of purchaseStatementTotals(report.purchases))
      textBlock(`${method.name} · ${formatUSD(method.cents / 100)}`, 19, "#172436", margin);
    textBlock(`Total asignado · ${formatUSD(report.purchases.reduce((sum, row) => sum + row.cents, 0) / 100)}`, 22, "#172436", margin);
    textBlock("Importes asignados de las compras vinculadas, antes de abonos.", 16, "#535b70", margin);
    y += 20;
  } else {
    write(
      `Por cobrar  ${formatUSD(report.closing.lent / 100)}`,
      24,
      "#172436",
      700,
    );
    write(
      `Por pagar  ${formatUSD(report.closing.borrowed / 100)}`,
      24,
      "#172436",
      700,
      600,
    );
    y += 34;
    if (report.from) {
      textBlock(
        `Saldo inicial: ${formatUSD(report.opening.lent / 100)} por cobrar · ${formatUSD(report.opening.borrowed / 100)} por pagar`,
        18,
        "#535b70",
        margin,
      );
    }
    y += 23;
  }
  if (y > 1400) newPage();
  showTable = true;
  tableHeader();

  function privateLines(line: StatementLine) {
    return [
      ...(privateDetails && line.account ? [line.account] : []),
      ...(privateDetails && line.note ? [line.note.replace(/\s+/g, " ")] : []),
    ];
  }
  const rows = report.byPaymentMethod
    ? report.purchases.map((row) => ({ ...row, amount: row.cents / 100, details: [row.method], parent: null }))
    : report.groups.flatMap(({ principal, balanceCents, adjustments }) => [
        {
          ...principal,
          amount: balanceCents / 100,
          parent: null,
          details: [
            `${principal.direction === "lent" ? "Por cobrar" : "Por pagar"} · Original ${formatUSD(principal.amount)}${principal.due ? ` · Vence ${principal.due}` : ""}`,
            ...(principal.items ?? []),
            ...privateLines(principal),
          ],
        },
        ...adjustments.map((line) => ({
          ...line,
          label: `${statementLabel[line.kind]}${report.from && line.date < report.from ? " · anterior al período" : ""}`,
          amount: -line.amount,
          parent: principal.label,
          details: privateLines(line),
        })),
      ]);
  if (rows.length === 0)
    textBlock(report.byPaymentMethod ? "Sin compras vinculadas en el período." : "Sin préstamos para este cierre.", 20, "#535b70", margin);
  for (const line of rows) {
    const { details } = line;
    const rowHeight = 40 + details.reduce((sum, detail) => sum + wrap(detail, 16, conceptX).length * 21, 0);
    const nextPage = y + rowHeight > 1450 && y > 325;
    if (nextPage) newPage();
    const indent = line.parent ? 20 : 0;
    write(line.date, 17, "#425167", 400, margin + 8);
    write(nextPage && line.parent ? `${line.label} · ${line.parent}` : line.label, line.parent ? 17 : 20, "#172436", line.parent ? 400 : 700, conceptX + indent, amountX - conceptX - indent - 16);
    ctx.textAlign = "right";
    write(formatUSD(line.amount), 20, "#172436", 700, width - margin - 8, 165);
    ctx.textAlign = "left";
    y += 23;
    for (const detail of details) textBlock(detail, 16, "#535b70", conceptX + indent);
    ctx.fillStyle = "#dce2ea";
    ctx.fillRect(margin, y - 7, width - margin * 2, 1);
    y += 17;
  }
  return pages;
}
