import type { Manual } from "../types";

export default {
  title: "Ahorros",
  summary:
    "Aparta dinero para metas de ahorro y consulta su avance. Las reservas para gastos previstos se gestionan en Provisiones.",
  sections: [
    {
      title: "Crear una meta de ahorro",
      text: "El formulario está en **Nueva meta de ahorro**.",
      steps: [
        "Escribe el **Nombre**.",
        "Escribe el **Objetivo (USD)** y la fecha objetivo si ya la conoces.",
        "En **Dónde apartas el dinero** deja **Apartado virtual** o elige una cuenta.",
        "Elige **Color** e **Ícono** y toca **Crear meta**.",
      ],
    },
    {
      title: "Aportar o retirar",
      steps: [
        "En la tarjeta abre **Aportar o retirar**.",
        "En **Operación** elige **Aportar** o **Retirar**, escribe el **Monto (USD)** y la **Fecha**.",
        "Si la meta está ligada a una cuenta, elige la **Otra cuenta (origen al aportar / destino al retirar)**.",
        "Toca **Registrar operación**.",
      ],
      tips: [
        "Con apartado virtual solo cambia lo apartado; los saldos de tus cuentas no se mueven.",
        "Con cuenta vinculada se registra una transferencia, y no puedes retirar más de lo aportado.",
      ],
    },
    {
      title: "Cargar un gasto a una meta",
      text: "Si pagaste algo de la meta con tu dinero normal (por ejemplo, una maleta para el viaje), cárgalo a la meta para que salga de lo apartado y quede constancia.",
      steps: [
        "En la meta, abre **Cargar un gasto a esta meta**.",
        "Busca el gasto y elígelo. Si solo una parte fue para la meta, cambia el monto.",
        "Toca **Cargar a la meta**.",
      ],
      tips: [
        "El avance de la meta no baja: lo aportado se mantiene y el gasto se suma a **Gastado**. Solo baja lo que **queda apartado**, sin mover tus cuentas, y así tu disponible se recupera.",
        "En **Gastado en esta meta** ves todo lo que se ha gastado en ella. Con **Quitar**, lo apartado vuelve.",
        "Un gasto solo se puede cargar a una meta, y nunca por más de lo que tienes apartado.",
        "Si borras el gasto en Movimientos, también se quita de la meta.",
      ],
    },
    {
      title: "Editar o eliminar",
      steps: [
        "Abre **Editar meta**, cambia lo que necesites y toca **Guardar cambios**.",
        "Para borrarla usa **Eliminar meta sin movimientos** y confirma con **Eliminar meta**.",
      ],
      tips: [
        "Solo se pueden eliminar metas que no tengan movimientos.",
        "La cuenta y el tipo quedan fijos una vez que registras movimientos.",
      ],
    },
    {
      title: "Ten en cuenta",
      tips: [
        "Un **Apartado virtual** no saca dinero de tu cuenta: es una marca sobre dinero que sigue en tus cuentas. Arriba se indica cuánto tienes reservado dentro de ellas.",
      ],
    },
    {
      title: "Ver el viaje o proyecto de una meta",
      text: "Si la meta está vinculada, toca el nombre del viaje o proyecto en su ficha para abrirlo. Para asociar o cambiar la meta, abre **Financiación** desde el viaje o proyecto.",
    },
  ],
} satisfies Manual;
