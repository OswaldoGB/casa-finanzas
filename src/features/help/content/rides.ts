import type { Manual } from "../types";

export default {
  title: "Raites",
  summary:
    "Lleva la cuenta de los viajes que le das a alguien con una tarifa fija, mándale su estado de cuenta y registra lo que te paga.",
  sections: [
    {
      title: "Agregar a la persona",
      steps: [
        "Abre **Agregar persona**, escribe su nombre y la **Tarifa por raite** (por ejemplo, $4).",
        "Toca **Agregar**. Aparece arriba como un botón para elegirla.",
      ],
    },
    {
      title: "Marcar los días",
      text: "En el calendario del mes toca cada día que la llevaste: queda marcado. Tócalo otra vez para quitarlo. Con las flechas cambias de mes.",
      tips: ["Cada raite guarda la tarifa de ese día: si después la cambias, los anteriores no cambian."],
    },
    {
      title: "Enviar el estado de cuenta",
      steps: [
        "Elige el mes y toca **Estado de cuenta**.",
        "Revisa el resumen: días, total del mes, saldo anterior, pagos y saldo pendiente.",
        "Toca **Copiar** para pegarlo en el chat, **WhatsApp** para abrirlo listo para enviar, o **Compartir**.",
      ],
    },
    {
      title: "Registrar un pago o abono",
      steps: [
        "En **Registrar pago o abono** escribe el monto (viene lo que te debe), la fecha y **¿A qué cuenta entró?**.",
        "Toca **Registrar pago**.",
      ],
      tips: [
        "El pago entra como **ingreso** a esa cuenta: sube su saldo y tu patrimonio, y aparece en Movimientos y Reportes.",
        "Con **Quitar** en **Pagos recibidos** se borra el ingreso. Si lo borras desde Movimientos, también se quita aquí.",
      ],
    },
    {
      title: "Ten en cuenta",
      tips: [
        "Los raites marcados no suman a tu patrimonio hasta que te pagan: solo el dinero recibido cuenta.",
        "Para dejar de usar a una persona, en **Editar** márcala como archivada; su historial se conserva.",
        "Usa los mismos permisos que Préstamos.",
      ],
    },
  ],
} satisfies Manual;
