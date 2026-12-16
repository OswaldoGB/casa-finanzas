import type { Manual } from "../types";

export default {
  title: "Provisiones",
  summary: "Aparta dinero para gastos previstos como el súper, emergencias o mantenimiento.",
  sections: [
    {
      title: "Qué toca apartar",
      text: "Revisa **Pendientes de apartar** para confirmar lo que ya venció y **Próximos aportes** para consultar lo previsto hasta dentro de 30 días.",
      tips: [
        "En **Programar aportes a la provisión**, elige un ingreso confirmado o un calendario. Si el aporte es automático y el saldo libre no alcanza, queda pendiente la parte que falta.",
        "Las fechas e importes de próximos aportes son estimaciones. El saldo real se comprueba al apartar.",
        "En un fondo mensual puedes conservar el sobrante, liberarlo al saldo disponible o reiniciar el ciclo manualmente.",
      ],
    },
    {
      title: "Adelantar el próximo aporte",
      steps: [
        "En un fondo programado por calendario, abre **Adelantar aporte** y elige la nueva fecha.",
        "La app mantiene el importe y el modo de registro de tu regla. Después del adelanto, los siguientes aportes siguen el calendario original.",
        "Puedes editar el adelanto o restaurar la fecha habitual mientras el aporte siga programado. Los fondos vinculados a un ingreso siguen la fecha en que ese ingreso queda publicado.",
      ],
    },
    {
      title: "Usar el fondo",
      steps: [
        "Abre **Apartar o retirar** para cambiar cuánto queda reservado.",
        "Registra el gasto en Movimientos y luego usa **Cargar gasto** para liberar la parte correspondiente de la reserva.",
        "Abre **Historial del fondo** para consultar aportes, retiros y gastos vinculados.",
      ],
    },
  ],
} satisfies Manual;
