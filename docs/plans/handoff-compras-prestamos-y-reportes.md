# Handoff de compras, préstamos y navegación

Diseño para la próxima implementación en Casa & Finanzas. Mantener Next.js y Supabase. Trabajar por entregas y validar cada una antes de pasar a la siguiente.

## 1. Compras staged y avisos de tarjeta

- Mantener el registro de gastos como hoy. Ofrecer **Dejar staged** al registrar una compra de tarjeta y en el detalle de una compra ya registrada. En esta primera entrega, limitarlo a compras publicadas en tarjeta.
- Una compra staged es un gasto real desde su fecha original y una deuda de tarjeta desde el cargo. Mostrar además **Patrimonio según pagos**, una cifra ajustada que difiere solo el remanente staged. Mostrar juntos el patrimonio neto contable, la cifra ajustada y el monto staged por cubrir. Usar la cifra contable para el historial patrimonial y el saldo disponible real para decisiones de caja.
- Ejemplo con $100 de efectivo y una compra de tarjeta de $50, sin otros movimientos. Al registrar el gasto, el patrimonio neto queda en $50. Si la compra está staged, **Patrimonio según pagos** muestra $100. Tras pagar $20, hay $80 de efectivo, $30 de deuda de tarjeta, $50 de patrimonio neto y $80 según pagos. Al cubrir los $30 restantes, ambas cifras convergen en $50. Mostrar el compromiso de $50 desde el inicio.
- Revisar primero `card_purchase_tracks`, `card_purchase_track_payments` y el flujo existente de pagos de tarjeta. Reutilizar sus movimientos y asignaciones. Ofrecer abono parcial, saldar y vincular un pago que ya existe. Cada dólar de un pago puede asignarse una sola vez entre compras. Una compra que ya tenga pagos conserva lo abonado al entrar a staged. Al corregir un pago, recalcular lo pendiente. Una compra saldada o un estado de cuenta pagado deben reflejar los importes cubiertos sin inventar asignaciones en casos ambiguos.
- Mantener independiente **lo pagado a la tarjeta** de **lo recibido de quien debe el préstamo**. Un abono del préstamo entra a la cuenta elegida y solo reduce lo pendiente del préstamo. Un abono staged aplica un pago real de la tarjeta y reduce lo pendiente de la compra. Ninguno crea un segundo gasto.
- Resolver corte y vencimiento en un cálculo compartido entre compra, préstamo, Inicio y Proyecciones. Usar fecha bancaria del estado de cuenta cuando esté disponible. Marcar fechas calculadas como estimadas y permitir corregir el corte si el banco movió el cargo. En cuotas, mostrar lo exigible en ese corte y el saldo total por separado.
- Avisar al corte y priorizar el vencimiento con avisos configurables de 7 días, 2 días y el mismo día. Reutilizar bandeja y entrega push. Revisar el modelo de notificaciones actual, que usa referencia a recordatorio, para admitir un destino de tarjeta o préstamo. Consolidar por corte, recalcular ante cambios de fecha o saldo y cancelar el aviso que ya no corresponda.

## 2. Vincular compras a préstamos y emitir estados de cuenta

- Extender el selector actual a préstamos ya registrados y compras sin ítems. Permitir varias compras, repartir cantidades cuando existan ítems y asignar importe cuando no existan. Conservar los saldos y abonos previos al agregar vínculos. Si hay dos salidas registradas para el mismo gasto, mostrar ambas para revisión. Mantener validación por hogar y límites de unidades o importes asignados.
- En la ficha mostrar vencimiento de tarjeta y saldo por cobrar. Si la tarjeta ya se pagó y la persona aún debe, mostrar **Tarjeta pagada · saldo por recuperar**. Si la persona saldó primero, su alerta desaparece y la obligación de tarjeta sigue su propio ciclo.
- En **Por persona → Estado de cuenta**, ofrecer hoy, al cierre de una fecha o entre fechas. Mostrar por separado lo que me deben y lo que debo, con saldo inicial y final cuando se elige un rango, compras, abonos y fechas. Calcular por fecha efectiva de movimientos publicados, usando los registros actuales. Usar un único conjunto de datos para vista previa, PNG y PDF. Incluir opción de ocultar cuentas y notas al compartir. Paginar el historial para conservar legibilidad.

## 3. Reportes y Proyecciones

- En Reportes, mostrar ingresos, gastos y balance contra el período anterior, con diferencias en dólares y porcentaje. Para mes en curso, comparar ventanas equivalentes. Mostrar gasto actual y anterior por categoría, participación, categorías que explican el cambio, presión sobre presupuestos y acceso a los movimientos de origen. Contabilizar cada compra una vez según su fecha. Mantener pagos de tarjeta, transferencias y abonos fuera del gasto de consumo.
- En Proyecciones, abrir en calendario de caja a 30 días con opción de 14 y conservar la vista mensual. Mostrar saldo tras cada evento, punto más bajo y fondos apartados. Incluir pagos de tarjeta y cuotas en su vencimiento, reconciliando obligaciones confirmadas y estimadas. Las compras staged forman parte de lo que se debe cubrir, sin sumarlas por segunda vez al pago del corte. Permitir simular un cobro de préstamo en una fecha o su retraso. Excluir esos cobros del escenario base hasta recibirlos.

## 4. Botón central en móvil

- Centralizar acciones por ruta, subvista y permisos. Inicio abre acciones rápidas. Movimientos crea un registro. Préstamos crea préstamo o deuda según la pestaña. Billetera crea cuenta en el listado y registra pago en el detalle de tarjeta. Listas e Inventario ofrecen acciones contextualizadas. Reportes abre filtros y Proyecciones abre el simulador. Usar Buscar como alternativa para pantallas sin una acción aplicable y cambiar el ícono y nombre accesible según la acción.
- Verificar apertura, cancelación, guardado y reapertura en la misma pantalla, además de permisos de solo lectura y navegación entre pestañas.

## 5. Calendario de ingresos y egresos

- Crear un calendario compartido en **Programados**. La recurrencia actual ofrece, entre otras, frecuencias de 14 días y mensual. Añadir una regla de dos fechas por mes, **día 15 menos un día** y **último día del mes menos un día**. Ejemplos: 14 y 30 de enero, 14 y 27 de febrero de 2027, 14 y 28 de febrero de 2028. Aplicar días calendario en la zona horaria del hogar, con corrección manual para festivos o cambios de pago.
- Permitir crear **Quincena** y **Honorarios freelance** como reglas independientes, con importe, cuenta, inicio y calendario editables. Ofrecer el calendario de quincena como plantilla para ambas. Mantener el importe y las fechas de honorarios editables por ocurrencia. El usuario completa los montos y cuentas al configurar.
- Cada ocurrencia conserva su fecha prevista y permite adelantarla, atrasarla, cambiar el importe, omitirla o asociar un movimiento ya registrado. Separar **editar solo este pago** de **editar este y los siguientes**. Conservar un identificador estable por ocurrencia para que moverla o reintentar el cron no cree duplicados.
- Mantener ingresos previstos en Proyecciones. Usar **confirmar recepción** como valor inicial para ingresos y permitir publicación automática cuando el usuario la active. Para egresos ofrecer **publicar automáticamente**, **confirmar** o **vincular cargo existente**. Admitir cuenta, tarjeta, categoría e importe. En la proyección, sustituir la ocurrencia prevista al confirmarla o vincularla.
- Un egreso programado que se cargará a una tarjeta se muestra como gasto previsto en su fecha de cargo y como salida de efectivo al pagar la tarjeta. Reusar el corte y vencimiento de la sección 1. Un pago de tarjeta programado y la obligación que cubre representan una sola salida en caja.

## 6. Rehacer Provisiones alrededor de los ingresos

- Convertir el helper actual en un plan de fondos con un disparador explícito. Debe poder usar un **ingreso confirmado** como origen o un calendario independiente. Ofrecer importe fijo por pago, porcentaje del ingreso y **completar una meta para una fecha**. Para esta última, repartir lo que falta entre las próximas ocurrencias elegibles y recalcular ante cambios sin reescribir aportes previos.
- Plantillas iniciales. **Súper del mes** se repone mensualmente y permite elegir si el sobrante se arrastra. **Emergencias** acumula hasta su tope. **Mantenimiento del pickup** puede llevar objetivo y fecha para el próximo servicio, usar dinero parcial y volver a planificar el siguiente.
- En cada fondo mostrar **apartado hoy**, **faltante**, **próximo aporte sugerido**, **gastado en el período** y **disponible del fondo**. Aclarar las diferencias entre progreso acumulado y dinero sobrante. Permitir confirmar o ejecutar aportes automáticamente tras el ingreso según la configuración.
- Apartar en la misma cuenta reduce lo disponible para gastar. Un traspaso real entre cuentas se representa con sus movimientos. Crear un egreso solo al registrar o vincular la compra real. Una compra pagada con el fondo libera la reserva correspondiente para que el saldo disponible reconozca ese dinero una sola vez.
- Ante fondos insuficientes, aplicar la prioridad configurada y dejar el remanente pendiente para confirmar. La suma de aportes automáticos no puede exceder lo disponible. Conservar aportes, retiros y egresos históricos al migrar. Antes de activar automatismos, mostrar una vista previa con fechas, importes y saldo disponible después de cada aporte.

## 7. Vincular viajes o proyectos con una meta

- Viajes ya usa un proyecto. Vincular la **meta existente al proyecto** y reutilizar esa relación en Viajes y Proyectos. Partir con una meta principal por proyecto. Permitir crearla desde el viaje o vincularla desde la meta, con acceso recíproco.
- Dar utilidad al caso actual, donde los gastos quedaron en la meta. Al enlazarla, mostrar **Revisar gastos existentes**. Sugerir los que ya están asociados a la meta, permitir seleccionarlos en bloque y vincular el movimiento al proyecto sin crear otro cargo. Mostrar conflictos si el movimiento ya pertenece a otro proyecto. Permitir asignar costos concretos del itinerario después.
- En el viaje mostrar **presupuesto previsto**, **aportado a la meta**, **gastado en el viaje**, **disponible en la meta** y **faltante para financiar el viaje**. En Ahorros mostrar el destino del fondo y los gastos vinculados. Un gasto compartido por meta, viaje y proyecto tiene un solo movimiento de origen. Desvincular la relación conserva el historial y los movimientos.

## Secuencia y verificaciones

1. Fechas de tarjeta compartidas, vínculos de compra y staged. Corregir el botón móvil en paralelo si se puede revisar de forma independiente.
2. Estado de cuenta por persona con pruebas de saldos históricos y coincidencia entre vista previa y exportación.
3. Calendario de ingresos y egresos, seguido del rework de Provisiones. Validar meses cortos y bisiestos, fechas adelantadas o atrasadas, ajuste de una ocurrencia, reintentos y fondos insuficientes.
4. Vínculo viaje, proyecto y meta. Probar el enlace de gastos históricos sin duplicarlos y comprobar las cifras en las tres pantallas.
5. Reportes comparativos y calendario de Proyecciones alimentados por las obligaciones, ocurrencias y reservas anteriores. Verificar compras en fecha de corte, cambio de fecha bancaria, abonos parciales y completos, corrección de pagos y ausencia de doble conteo. Probar el flujo con sesión y en móvil antes de publicar.

### Primera entrega de calendario

Añadir la frecuencia de quincena anticipada en Ajustes → Recurrentes. Compartir las mismas fechas entre la ejecución, el resumen SQL y la proyección. Validar el primer vencimiento y febrero normal y bisiesto, conservando las frecuencias existentes.
