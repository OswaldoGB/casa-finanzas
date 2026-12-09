import type { Manual } from "../types";

export default {
  title: "Notificaciones",
  summary: "Revisa los recordatorios y los avisos de tus tarjetas en la campana de la app.",
  sections: [
    {
      title: "Cortes y vencimientos",
      text: "Elige si quieres recibir un aviso al corte y 7 días antes, 2 días antes o el día del pago. Los avisos se agrupan por persona y corte, y cubren compras staged y compras de tarjeta vinculadas a préstamos pendientes.",
      tips: [
        "Cuando registras la fecha de pago del banco, esa fecha reemplaza la estimada en los avisos del corte.",
        "Al saldar el estado de cuenta, se retira el aviso. El préstamo conserva su saldo por cobrar hasta que se registre su abono.",
      ],
    },
    {
      title: "Recibir avisos en el teléfono",
      text: "Abre la bandeja en el teléfono, activa el dispositivo y permite los envíos. Usa el botón de prueba en esa pantalla para comprobar la entrega.",
    },
  ],
} satisfies Manual;
