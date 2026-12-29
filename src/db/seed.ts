import bcrypt from 'bcryptjs';
import { count, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  appSettings,
  clients,
  emailOutbox,
  exchangeRates,
  installationOrders,
  internetPlans,
  payments,
  staffAccounts,
  transactions,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;
let seededDone = false;

export async function ensureSeedData(): Promise<void> {
  if (seededDone) return;
  if (seedPromise) return seedPromise;

  seedPromise = runSeed(false)
    .then(() => {
      seededDone = true;
    })
    .catch((err) => {
      console.error('Seed check error:', err);
      seedPromise = null;
    });

  return seedPromise;
}

export async function loadDemoData(): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key: 'skip_auto_seed', value: 'false' })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: 'false', updatedAt: new Date() },
    });
  seededDone = true;
  await runSeed(true);
}

async function runSeed(forceDemo: boolean): Promise<void> {
  if (!forceDemo) {
    const [skipFlag] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, 'skip_auto_seed'))
      .limit(1);
    if (skipFlag?.value === 'true') {
      return;
    }

    const [{ totalStaff }] = await db.select({ totalStaff: count() }).from(staffAccounts);
    if (Number(totalStaff) > 0) {
      return;
    }
  }

  console.log('Inicializando datos demo de FIBRACLIENT en PostgreSQL...');

  // 1. Staff accounts (Admin + 2 Technicians)
  const adminHash = await bcrypt.hash('FibraAdmin2026!', 10);
  const techHash = await bcrypt.hash('Tecnico2026!', 10);

  await db
    .insert(staffAccounts)
    .values([
      {
        username: 'admin',
        passwordHash: adminHash,
        fullName: 'Alejandro Morales',
        email: 'admin@fibraclient.com.ve',
        phone: '0412-5551001',
        role: 'admin',
        active: true,
      },
      {
        username: 'tecnico1',
        passwordHash: techHash,
        fullName: 'Carlos Mendoza',
        email: 'cmendoza@fibraclient.com.ve',
        phone: '0414-5552040',
        role: 'tecnico',
        active: true,
      },
      {
        username: 'tecnico2',
        passwordHash: techHash,
        fullName: 'Luis Rojas',
        email: 'lrojas@fibraclient.com.ve',
        phone: '0424-5553088',
        role: 'tecnico',
        active: true,
      },
    ])
    .onConflictDoNothing();

  const allStaff = await db.select().from(staffAccounts);
  const tech1 = allStaff.find((s) => s.username === 'tecnico1');
  const tech2 = allStaff.find((s) => s.username === 'tecnico2');

  // 2. Daily Exchange Rates (referencia actualizada BCV / Binance P2P / Euro)
  let bcvRate = 950.05;
  const binanceRate = 1102.15;
  const euroRate = 1013.56;

  const [latestRate] = await db
    .select()
    .from(exchangeRates)
    .orderBy(desc(exchangeRates.id))
    .limit(1);

  if (!latestRate) {
    await db.insert(exchangeRates).values({
      bcvUsd: bcvRate,
      binanceUsdt: binanceRate,
      euroVes: euroRate,
      source: 'BCV / Binance P2P (actualizado)',
      updatedBy: 'sistema',
    });
  } else {
    bcvRate = Number(latestRate.bcvUsd) || bcvRate;
  }

  // 3. Internet Plans
  const insertedPlans = await db
    .insert(internetPlans)
    .values([
      {
        name: 'Fibra Hogar 50 Mbps',
        speedMbps: 50,
        priceUsd: 20,
        description: 'Navegación residencial simétrica para hasta 4 dispositivos.',
      },
      {
        name: 'Fibra Familia 100 Mbps',
        speedMbps: 100,
        priceUsd: 28,
        description: 'Ideal para streaming Full HD, teletrabajo y clases en línea.',
      },
      {
        name: 'Fibra Pro 200 Mbps',
        speedMbps: 200,
        priceUsd: 40,
        description: 'Alta velocidad simétrica para hogares conectados y gaming.',
      },
      {
        name: 'Fibra Negocios 400 Mbps',
        speedMbps: 400,
        priceUsd: 65,
        description: 'Enlace prioritario con soporte técnico preferencial para comercios.',
      },
      {
        name: 'Fibra Dedicada 600 Mbps',
        speedMbps: 600,
        priceUsd: 95,
        description: 'Ancho de banda corporativo con IP fija opcional.',
      },
    ])
    .onConflictDoNothing()
    .returning();

  const plansList = insertedPlans.length
    ? insertedPlans
    : await db.select().from(internetPlans);

  // 4. Realistic Venezuelan Clients (60 initial subscribers + demo client)
  const firstNames = [
    'María', 'José', 'Ana', 'Carlos', 'Luis', 'Gabriela', 'Daniela', 'Jesús',
    'Yolanda', 'Ricardo', 'Patricia', 'Jorge', 'Sofía', 'Miguel', 'Andrea', 'Fernando',
    'Valeria', 'Pedro', 'Camila', 'Hector', 'Elena', 'Rafael', 'Mariana', 'Diego',
  ];
  const lastNames = [
    'González', 'Rodríguez', 'Pérez', 'Hernández', 'García', 'Martínez', 'López', 'Sánchez',
    'Ramírez', 'Torres', 'Flores', 'Díaz', 'Castillo', 'Mendoza', 'Vargas', 'Rojas',
    'Salazar', 'Romero', 'Suárez', 'Contreras', 'Ortega', 'Morales', 'Delgado', 'Herrera',
  ];
  const sectors = [
    'Av. Bolívar, Urb. El Centro',
    'Calle Comercio, Sector La Paz',
    'Urb. Las Acacias, Calle 4',
    'Res. Los Pinos, Torre B',
    'Av. Miranda, Edif. Sol',
    'Sector Santa Rosa, Calle 12',
    'Urb. Altamira Norte, Casa 18',
    'Av. Intercomunal, Local 7',
    'Barrio Obrero, Carrera 14',
    'Urb. El Bosque, Quinta Ana',
  ];
  const prefixes = ['0412', '0414', '0424', '0416', '0426'];

  const demoPassHash = await bcrypt.hash('FibraDemo26', 8);
  const clientValues: Array<typeof clients.$inferInsert> = [
    {
      nombre: 'María',
      apellido: 'González',
      cedula: 'V-19452310',
      email: 'maria.gonzalez@correo.com.ve',
      direccion: 'Urb. Las Acacias, Calle 4, Casa 12',
      telefono: '0414-5829104',
      planId: plansList[1]?.id ?? plansList[0].id,
      fechaInstalacion: '2026-06-15',
      fechaCorte: '15',
      estado: 'mora',
      passwordHash: demoPassHash,
      tempPasswordPreview: 'FibraDemo26',
      mustChangePassword: true,
      saldoUsd: plansList[1]?.priceUsd ?? 28,
      ultimoPago: '2026-11-15',
    },
  ];

  const defaultClientHash = await bcrypt.hash('FC-84k29mPq', 8);
  for (let i = 1; i <= 59; i++) {
    const fn = firstNames[i % firstNames.length];
    const ln = lastNames[(i * 3) % lastNames.length];
    const cedNum = 12450100 + i * 241713;
    const plan = plansList[i % plansList.length];
    const day = String((i % 26) + 1).padStart(2, '0');
    const installMonth = String(((i % 8) + 2)).padStart(2, '0');
    let estado = 'activo';
    let saldo = 0;
    const fechaCorte = String((i % 26) + 1);
    let ultimoPago: string | null = `2026-12-${day}`;

    if (i % 7 === 0) {
      estado = 'mora';
      saldo = plan.priceUsd;
      ultimoPago = `2026-11-${day}`;
    } else if (i % 19 === 0) {
      estado = 'suspendido';
      saldo = plan.priceUsd * 2;
      ultimoPago = `2026-10-${day}`;
    } else if (i >= 56) {
      estado = 'por_instalar';
      saldo = 0;
      ultimoPago = null;
    }

    const emailSlug = `${fn}.${ln}.${i}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    clientValues.push({
      nombre: fn,
      apellido: ln,
      cedula: `V-${cedNum}`,
      email: `${emailSlug}@correo.com.ve`,
      direccion: `${sectors[i % sectors.length]}, Casa ${i + 1}`,
      telefono: `${prefixes[i % prefixes.length]}-${String(1000000 + i * 13457).slice(0, 7)}`,
      planId: plan.id,
      fechaInstalacion: `2026-${installMonth}-${day}`,
      fechaCorte,
      estado,
      passwordHash: defaultClientHash,
      tempPasswordPreview: i <= 6 ? 'FC-84k29mPq' : null,
      mustChangePassword: i <= 6,
      saldoUsd: saldo,
      ultimoPago,
    });
  }

  const insertedClients = await db
    .insert(clients)
    .values(clientValues)
    .onConflictDoNothing()
    .returning();

  const allClients =
    insertedClients.length >= clientValues.length
      ? insertedClients
      : await db.select().from(clients);

  // 5. Email outbox demo entries (only seed if empty to stay idempotent)
  const [{ totalEmails }] = await db.select({ totalEmails: count() }).from(emailOutbox);
  if (Number(totalEmails) === 0 && allClients[0]) {
    await db.insert(emailOutbox).values([
      {
        clientId: allClients[0].id,
        toEmail: allClients[0].email,
        cedula: allClients[0].cedula,
        subject: 'Bienvenido a FIBRACLIENT — Tus credenciales de acceso',
        bodyPreview: `Hola ${allClients[0].nombre}, tu cuenta ha sido creada. Usuario: ${allClients[0].cedula} · Contraseña temporal: FibraDemo26. Por seguridad te recomendamos cambiarla al ingresar.`,
        status: 'enviado_demo',
      },
      ...allClients.slice(1, 5).map((c) => ({
        clientId: c.id,
        toEmail: c.email,
        cedula: c.cedula,
        subject: 'Bienvenido a FIBRACLIENT — Tus credenciales de acceso',
        bodyPreview: `Hola ${c.nombre}, tu cuenta ha sido creada. Usuario: ${c.cedula} · Contraseña temporal: FC-84k29mPq. Ingresa al portal para consultar tu plan y reportar pagos.`,
        status: 'enviado_demo',
      })),
    ]);
  }

  // 6. Installation Orders for Technician Portal
  const pendingClients = allClients.filter((c) => c.estado === 'por_instalar').slice(0, 4);
  const activeSample = allClients.slice(2, 8);
  const orderValues: Array<typeof installationOrders.$inferInsert> = [
    ...pendingClients.map((c, idx) => {
      const plan = plansList.find((p) => p.id === c.planId);
      return {
        orderCode: `INS-2026-010${idx + 1}`,
        clientId: c.id,
        clientName: `${c.nombre} ${c.apellido}`,
        cedula: c.cedula,
        telefono: c.telefono,
        direccion: c.direccion,
        planName: plan?.name ?? 'Fibra Familia 100 Mbps',
        scheduledDate: `2026-12-${String(28 + (idx % 3)).padStart(2, '0')}`,
        estado: idx < 2 ? 'disponible' : 'asignada',
        technicianId: idx < 2 ? null : tech1?.id ?? null,
        technicianName: idx < 2 ? null : tech1?.fullName ?? null,
        notes: idx < 2 ? 'Cliente disponible en horario de la mañana.' : 'Confirmar caja NAP cercana antes de salir.',
      };
    }),
    {
      orderCode: 'INS-2026-0106',
      clientId: null,
      clientName: 'Inversiones El Sol C.A.',
      cedula: 'J-40912834',
      telefono: '0412-9910422',
      direccion: 'Av. Principal Centro Empresarial, Piso 2, Ofic. 24',
      planName: 'Fibra Negocios 400 Mbps',
      scheduledDate: '2026-12-29',
      estado: 'disponible',
      technicianId: null,
      technicianName: null,
      notes: 'Requiere 25 metros de drop y configuración de router doble banda.',
    },
    {
      orderCode: 'INS-2026-0107',
      clientId: null,
      clientName: 'Roberto Pimentel',
      cedula: 'V-16304912',
      telefono: '0424-3118874',
      direccion: 'Urb. Valle Verde, Calle 7, Casa 9',
      planName: 'Fibra Pro 200 Mbps',
      scheduledDate: '2026-12-30',
      estado: 'disponible',
      technicianId: null,
      technicianName: null,
      notes: 'Instalación nueva, cliente solicita llegada después de la 1:00 PM.',
    },
    {
      orderCode: 'INS-2026-0108',
      clientId: activeSample[0]?.id ?? null,
      clientName: activeSample[0] ? `${activeSample[0].nombre} ${activeSample[0].apellido}` : 'Andrea Salazar',
      cedula: activeSample[0]?.cedula ?? 'V-20112233',
      telefono: activeSample[0]?.telefono ?? '0414-2003344',
      direccion: activeSample[0]?.direccion ?? 'Sector Santa Rosa, Calle 12',
      planName: 'Fibra Familia 100 Mbps',
      scheduledDate: '2026-12-28',
      estado: 'en_progreso',
      technicianId: tech2?.id ?? null,
      technicianName: tech2?.fullName ?? null,
      notes: 'Fusión realizada en NAP-14, configurando ONT.',
    },
    {
      orderCode: 'INS-2026-0109',
      clientId: activeSample[1]?.id ?? null,
      clientName: activeSample[1] ? `${activeSample[1].nombre} ${activeSample[1].apellido}` : 'Fernando Díaz',
      cedula: activeSample[1]?.cedula ?? 'V-18223344',
      telefono: activeSample[1]?.telefono ?? '0416-3004455',
      direccion: activeSample[1]?.direccion ?? 'Res. Los Pinos, Torre B',
      planName: 'Fibra Pro 200 Mbps',
      scheduledDate: '2026-12-24',
      estado: 'completada',
      technicianId: tech1?.id ?? null,
      technicianName: tech1?.fullName ?? null,
      notes: 'Instalación entregada y verificada con test de velocidad.',
      ontSerial: 'ZTEG-C8129A04',
      signalDbm: '-18.4 dBm',
      completedAt: new Date('2026-12-24T15:30:00Z'),
    },
    {
      orderCode: 'INS-2026-0110',
      clientId: activeSample[2]?.id ?? null,
      clientName: activeSample[2] ? `${activeSample[2].nombre} ${activeSample[2].apellido}` : 'Camila Vargas',
      cedula: activeSample[2]?.cedula ?? 'V-23445566',
      telefono: activeSample[2]?.telefono ?? '0412-6007788',
      direccion: activeSample[2]?.direccion ?? 'Urb. Altamira Norte, Casa 18',
      planName: 'Fibra Hogar 50 Mbps',
      scheduledDate: '2026-12-22',
      estado: 'completada',
      technicianId: tech2?.id ?? null,
      technicianName: tech2?.fullName ?? null,
      notes: 'Conexión estable, potencia óptica óptima.',
      ontSerial: 'HWTC-92E14B72',
      signalDbm: '-19.1 dBm',
      completedAt: new Date('2026-12-22T18:10:00Z'),
    },
  ];
  await db.insert(installationOrders).values(orderValues).onConflictDoNothing();

  // 7. Historical BDV Payments + Monthly Ingresos & Egresos Ledger (6 months: Jul - Dec 2026)
  const banks = ['0102', '0105', '0108', '0134', '0172', '0191'];
  const paymentValues: Array<typeof payments.$inferInsert> = [];
  if (allClients.length > 0 && plansList.length > 0) {
    for (let i = 0; i < 24; i++) {
      const c = allClients[(i + 1) % allClients.length];
      if (!c) continue;
      const plan = plansList.find((p) => p.id === c.planId) ?? plansList[0];
      if (!plan) continue;
      const day = String(((i % 25) + 1)).padStart(2, '0');
      const month = i < 16 ? '12' : '11';
      const ref = `84${String(210000 + i * 3719).slice(0, 6)}`;
      paymentValues.push({
        clientId: c.id,
        cedula: c.cedula,
        clientName: `${c.nombre} ${c.apellido}`,
        planName: plan.name,
        amountUsd: plan.priceUsd,
        amountBs: Number((plan.priceUsd * bcvRate).toFixed(2)),
        exchangeRateUsed: bcvRate,
        rateType: 'BCV',
        method: i % 4 === 0 ? 'transferencia_bdv' : 'pago_movil_bdv',
        reference: ref,
        bankOrigin: banks[i % banks.length],
        phoneOrigin: c.telefono,
        bdvStatus: 'confirmado',
        bdvResponseCode: '00',
        bdvTransactionId: `BDV-2026${month}${day}-${ref}`,
        paidAt: `2026-${month}-${day}`,
      });
    }
  }

  const insertedPayments = paymentValues.length
    ? await db.insert(payments).values(paymentValues).onConflictDoNothing().returning()
    : [];

  const monthlySummary = [
    { month: '2026-07', income: 1680, expense: 940 },
    { month: '2026-08', income: 1890, expense: 1020 },
    { month: '2026-09', income: 2140, expense: 1110 },
    { month: '2026-10', income: 2380, expense: 1245 },
    { month: '2026-11', income: 2620, expense: 1320 },
    { month: '2026-12', income: 2890, expense: 1390 },
  ];

  const [{ totalTx }] = await db.select({ totalTx: count() }).from(transactions);
  const txValues: Array<typeof transactions.$inferInsert> = [];

  if (Number(totalTx) === 0) {
    for (const m of monthlySummary) {
      txValues.push(
        {
          type: 'ingreso',
          category: 'Mensualidades Internet',
          description: `Cobro consolidado mensualidades (${m.month})`,
          amountUsd: Number((m.income * 0.82).toFixed(2)),
          amountBs: Number((m.income * 0.82 * bcvRate).toFixed(2)),
          reference: `LOT-${m.month.replace('-', '')}-01`,
          date: `${m.month}-18`,
        },
        {
          type: 'ingreso',
          category: 'Instalaciones',
          description: `Derechos de instalación y routers (${m.month})`,
          amountUsd: Number((m.income * 0.18).toFixed(2)),
          amountBs: Number((m.income * 0.18 * bcvRate).toFixed(2)),
          reference: `INS-${m.month.replace('-', '')}-02`,
          date: `${m.month}-22`,
        },
        {
          type: 'egreso',
          category: 'Fibra Troncal / Proveedor',
          description: `Pago enlace dedicado mayorista (${m.month})`,
          amountUsd: Number((m.expense * 0.42).toFixed(2)),
          amountBs: Number((m.expense * 0.42 * bcvRate).toFixed(2)),
          reference: `TRK-${m.month.replace('-', '')}-11`,
          date: `${m.month}-05`,
        },
        {
          type: 'egreso',
          category: 'Nómina y Técnicos',
          description: `Honorarios técnicos de campo y soporte (${m.month})`,
          amountUsd: Number((m.expense * 0.35).toFixed(2)),
          amountBs: Number((m.expense * 0.35 * bcvRate).toFixed(2)),
          reference: `NOM-${m.month.replace('-', '')}-15`,
          date: `${m.month}-15`,
        },
        {
          type: 'egreso',
          category: 'Equipos e Infraestructura',
          description: `Equipos ONT, conectores SC/APC y energía nodo (${m.month})`,
          amountUsd: Number((m.expense * 0.23).toFixed(2)),
          amountBs: Number((m.expense * 0.23 * bcvRate).toFixed(2)),
          reference: `EQP-${m.month.replace('-', '')}-20`,
          date: `${m.month}-20`,
        },
      );
    }
  }

  // Link recent individual payments to ledger entries for December
  for (const p of insertedPayments.slice(0, 6)) {
    txValues.push({
      type: 'ingreso',
      category: 'Pago BDV Conciliado',
      description: `Pago ${p.clientName} (${p.cedula}) — ${p.planName}`,
      amountUsd: p.amountUsd,
      amountBs: p.amountBs,
      reference: p.reference,
      date: p.paidAt,
      paymentId: p.id,
    });
  }

  if (txValues.length > 0) {
    await db.insert(transactions).values(txValues);
  }
  console.log('Seed de FIBRACLIENT completado.');
}
