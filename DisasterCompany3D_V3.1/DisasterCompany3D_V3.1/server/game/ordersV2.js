// Disaster Company 3D – V2.0 Auftragstypen (Industrial Expansion).
// Alle Generatoren sind kartenunabhängig: sie holen sich Ziele über Layout-Zonen mit Fallbacks.

import { zoneByKey, findZone } from '../../shared/maps.js';

const COLORS = ['#f59e0b', '#38bdf8', '#34d399', '#fb923c', '#a78bfa', '#f97316'];

export function zoneOf(layout, ...keys) {
  for (const key of keys) {
    if (!key) continue;
    const z = zoneByKey(layout, key) || findZone(layout, key);
    if (z && typeof z.x === 'number') return z;
  }
  return null;
}

function isHarbor(layout) { return layout.id === 'harbor'; }

function pickMachine(world, types = null) {
  const list = [...(world.machines?.values?.() || [])].filter((m) => !types || types.includes(m.type));
  if (!list.length) return null;
  return list[Math.floor(Math.random() * list.length)];
}

function pickVehicle(world, types) {
  for (const t of types) {
    for (const v of world.vehicles.values()) if (v.type === t) return v;
  }
  return null;
}

function zoneTarget(zone) {
  return { kind: 'zone', x: zone.x, z: zone.z, r: zone.r, label: zone.label, color: zone.color, y: zone.y };
}

function deliverItems(ctx, order, { kinds, target, targetKind = 'zone', extraFor = () => ({}), optsFor = () => ({}), timeLimit, mult = 1, desc, progressText, spawnAt = null, qty = null, markers = null }) {
  const { helpers } = ctx;
  helpers.buildCommon(order, { diff: ctx.diff, qty: qty ?? kinds.length, mult, timeLimit, round: ctx.round, type: order.type });
  order.desc = desc; order.progressText = progressText;
  if (markers) markers.forEach((m) => order.markers.push(m));
  else helpers.addZoneMarker(order.markers, target);
  const spots = spawnAt || helpers.spotsAvoiding(target, kinds.length);
  kinds.forEach((kind, i) => {
    const [x, z] = spots[i % spots.length];
    const prop = ctx.spawnItem(kind, x, z, { yaw: helpers.rand(-0.5, 0.5), ...optsFor(kind, i) });
    if (!prop) return;
    helpers.addItem(prop, { ...(targetKind === 'zone' ? target : { x: target.x, z: target.z, r: target.r || 2.6, label: target.label, color: target.color }), kind: targetKind }, extraFor(kind, i));
  });
}

function specialItem(ctx, order, target, extra = {}) {
  const item = {
    id: order.id + '-' + order.items.length, propId: null, done: false,
    targetKind: target.kind || 'zone', targetZoneId: target.id || null,
    target: { x: target.x, z: target.z, r: target.r, label: target.label, color: target.color },
    ...extra,
  };
  order.items.push(item);
  return item;
}

const V2_GENERATORS = {
  cold_chain(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'cold', 'hall1', 'hall2');
    const qty = Math.min(4, 2 + diff);
    const kinds = Array.from({ length: qty }, () => 'cold_box');
    deliverItems(ctx, order, {
      kinds, target,
      timeLimit: 190 + diff * 35 + qty * 10,
      desc: `Kühlkette sichern! Bringe ${qty} Kühlboxen zügig und unbeschädigt zum Ziel „${target.label}“.`,
      progressText: `0 / ${qty} Kühlware geliefert`,
    });
  },

  asrs_storage(ctx, order) {
    const { world, layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'asrs', 'hall1', 'container_yard');
    const qty = diff === 1 ? 1 : diff === 2 ? 2 : helpers.randInt(2, 3);
    helpers.buildCommon(order, { diff, qty, timeLimit: 250 + diff * 40 + qty * 25, round: ctx.round, type: order.type });
    order.desc = `Lagere ${qty} ${qty === 1 ? 'Palette' : 'Paletten'} im automatisierten Hochregallager „${target.label}“ ein. Nutze Gabelstapler oder Hochregalstapler.`;
    order.progressText = `0 / ${qty} Paletten im Hochregal`;
    helpers.addZoneMarker(order.markers, target);
    const spots = helpers.spotsAvoiding(target, qty);
    for (let i = 0; i < qty; i++) {
      const [x, z] = spots[i];
      helpers.spawnLoadedPallet(x, z, target);
    }
  },

  repair_vehicle(ctx, order) {
    const { world, layout, diff, helpers } = ctx;
    const vehicle = pickVehicle(world, ['truck', 'wheel_loader', 'forklift', 'evan', 'sweeper', 'van']);
    const station = (layout.repairStations || [])[0] || zoneOf(layout, 'repair', 'repair_harbor', 'control');
    helpers.buildCommon(order, { diff, qty: 1, mult: 1.35, timeLimit: 240 + diff * 35, round: ctx.round, type: order.type });
    if (!vehicle || !station) { order.desc = 'Kein Fahrzeug für die Reparatur gefunden.'; return false; }
    world.damageVehicle(vehicle.id, 0.42 + diff * 0.05, 'order');
    order.meta.vehicleId = vehicle.id;
    order.desc = `Repariere ${vehicle.def.name} (${vehicle.id}) in der „${station.label}“. Fahre es zur Station und halte [E] gedrückt bzw. repariere es als Mechaniker.`;
    order.progressText = '0 / 1 Fahrzeug repariert';
    order.markers.push({ id: station.id, x: station.x, z: station.z, r: station.radius || 3.5, label: station.label, color: '#f97316', kind: 'repair' });
    specialItem(ctx, order, { kind: 'vehicle_repair', x: station.x, z: station.z, r: station.radius || 3.5, label: station.label, color: '#f97316' }, { vehicleId: vehicle.id });
    return true;
  },

  garage_delivery(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'garage', 'truck_terminal', 'hall1');
    const qty = Math.min(4, 2 + diff);
    const kinds = Array.from({ length: qty }, (_, i) => (i % 2 ? 'spare_part' : 'toolbox'));
    deliverItems(ctx, order, {
      kinds, target,
      timeLimit: 200 + diff * 35 + qty * 10,
      desc: `Liefere Ersatzteile und Werkzeug zur Fahrzeuggarage „${target.label}“ (${qty} Teile).`,
      progressText: `0 / ${qty} Ersatzteile geliefert`,
    });
  },

  production_supply(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'production', 'hall2', 'hall1');
    const qty = Math.min(3, 1 + diff);
    const kinds = Array.from({ length: qty }, (_, i) => (i % 2 ? 'box_large' : 'barrel'));
    deliverItems(ctx, order, {
      kinds, target,
      timeLimit: 230 + diff * 35 + qty * 20,
      desc: `Bringe ${qty} Rohstoffbehälter in die Produktion „${target.label}“. Schwere Behälter brauchen zwei Träger oder ein Fahrzeug.`,
      progressText: `0 / ${qty} Rohstoffe geliefert`,
    });
  },

  packaging_run(ctx, order) {
    const { world, diff, helpers } = ctx;
    const machine = pickMachine(world, ['packer']);
    if (!machine) return false;
    const qty = Math.min(5, 2 + diff);
    const kinds = Array.from({ length: qty }, () => 'parcel_sort');
    const target = { kind: 'machine', x: machine.x, z: machine.z, r: 2.8, label: machine.label, color: '#38bdf8' };
    deliverItems(ctx, order, {
      kinds, target, targetKind: 'machine',
      extraFor: () => ({ machineId: machine.id }),
      timeLimit: 210 + diff * 30 + qty * 8,
      desc: `Bringe ${qty} Pakete zur Verpackungsmaschine „${machine.label}“ und wirf sie in den Einlauf (Nähe genügt).`,
      progressText: `0 / ${qty} Pakete an der Maschine`,
    });
  },

  container_loading(ctx, order) {
    const { layout, diff, world, helpers } = ctx;
    const harbor = isHarbor(layout);
    const target = harbor ? zoneOf(layout, 'quay', 'truck_terminal') : zoneOf(layout, 'yard', 'container_yard');
    const qty = diff >= 3 ? 2 : 1;
    helpers.buildCommon(order, { diff, qty, mult: 1.45, timeLimit: 240 + diff * 40, round: ctx.round, type: order.type });
    order.desc = harbor
      ? `Verlade ${qty} Container: Hebe ${qty === 1 ? 'den Container' : 'die Container'} mit dem Hafenkran vom Schiff und setze ${qty === 1 ? 'ihn' : 'sie'} in der Zone „${target.label}“ ab.`
      : `Verlade ${qty} Container: Hebe ${qty === 1 ? 'den Kleinstcontainer' : 'die Kleinstcontainer'} mit dem Mobilkran in die Zone „${target.label}“ am Containerhof.`;
    order.progressText = `0 / ${qty} Container verladen`;
    helpers.addZoneMarker(order.markers, target);
    const spots = harbor
      ? [[-33, -38], [-33, -34]]
      : [[59, 86], [66, 95]];
    for (let i = 0; i < qty; i++) {
      const [x, z] = spots[i];
      const prop = ctx.spawnItem('shipping_container_small', x, z, { y: harbor ? 0.2 + 1.2 + 0.02 : 1.2 + 0.02, yaw: harbor ? 0 : Math.PI / 2, exact: true, noNudge: true });
      if (prop) helpers.addItem(prop, { ...target, kind: 'zone' });
    }
  },

  admin_delivery(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'admin', 'control', 'hall1');
    const qty = Math.min(5, 2 + diff);
    const kinds = Array.from({ length: qty }, () => 'document_box');
    deliverItems(ctx, order, {
      kinds, target,
      timeLimit: 215 + diff * 30 + qty * 8,
      desc: `Bringe ${qty} Aktenkisten in die Verwaltung „${target.label}“.`,
      progressText: `0 / ${qty} Akten geliefert`,
    });
  },

  underground_retrieval(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'cleanup', 'receiving', 'hall1');
    const qty = Math.min(4, 2 + diff);
    const kinds = Array.from({ length: qty }, (_, i) => (i % 2 ? 'trash_bag' : 'box_small'));
    const underground = isHarbor(layout) ? [[-33, 31], [-34, 27]] : [[49, 130], [55, 134], [61, 138], [64, 131]];
    deliverItems(ctx, order, {
      kinds, target,
      spawnAt: underground.map((p) => [p[0], p[1]]),
      optsFor: () => ({ y: (isHarbor(layout) ? 0.2 : -4) + 0.35, exact: true, noNudge: true }),
      timeLimit: 250 + diff * 35 + qty * 10,
      desc: isHarbor(layout)
        ? `Hole ${qty} Behälter aus dem Schiffsraum/an Deck und bringe sie zur Zone „${target.label}“.`
        : `Steige über die Rampe ins Untergeschoss und hole ${qty} Behälter aus dem unterirdischen Lager zur Zone „${target.label}“.`,
      progressText: `0 / ${qty} Behälter geborgen`,
    });
  },

  truck_loading(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'truck_dock', 'truck_terminal', 'hall1');
    const qty = Math.min(6, 3 + diff);
    const kinds = Array.from({ length: qty }, (_, i) => (i % 2 ? 'box_medium' : 'box_large'));
    deliverItems(ctx, order, {
      kinds, target,
      timeLimit: 215 + diff * 35 + qty * 8,
      desc: `Stelle die LKW-Ladung zusammen: Bringe ${qty} Pakete zur LKW-Verladestation „${target.label}“.`,
      progressText: `0 / ${qty} Frachtstücke bereit`,
    });
  },

  canteen_supply(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'canteen', 'hall2', 'control');
    const qty = Math.min(4, 2 + diff);
    const kinds = Array.from({ length: qty }, () => 'cold_box');
    deliverItems(ctx, order, {
      kinds, target,
      timeLimit: 190 + diff * 30 + qty * 9,
      desc: `Versorge die Kantine „${target.label}“ mit ${qty} frischen Lieferboxen.`,
      progressText: `0 / ${qty} Lieferboxen in der Kantine`,
    });
  },

  recycling_sort(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'recycling', 'container_yard', 'cleanup');
    const qty = Math.min(6, 3 + diff);
    const kinds = Array.from({ length: qty }, (_, i) => (i % 2 ? 'scrap_pile' : 'trash_bag'));
    deliverItems(ctx, order, {
      kinds, target,
      timeLimit: 200 + diff * 30 + qty * 8,
      desc: `Sammle ${qty} Wertstoffstücke ein und bringe sie in die Recyclinganlage „${target.label}“.`,
      progressText: `0 / ${qty} Wertstoffe sortiert`,
    });
  },

  forklift_course(ctx, order) {
    const { layout, diff, helpers } = ctx;
    let targets;
    if (layout.zones?.storage) {
      const all = Object.values(layout.zones.storage);
      targets = helpers.sample(all, 2);
    } else {
      targets = [zoneOf(layout, 'hall1'), zoneOf(layout, 'hall2')].filter(Boolean);
    }
    if (!targets.length) return false;
    const qty = targets.length;
    helpers.buildCommon(order, { diff, qty, mult: 1.25, timeLimit: 170 + diff * 25, round: ctx.round, type: order.type });
    order.desc = `Stapler-Parcours: Bringe ${qty} ${qty === 1 ? 'Palette' : 'Paletten'} zügig zu ${qty === 1 ? 'dem markierten Lagerplatz' : 'den markierten Lagerplätzen'} (${targets.map((t) => t.label).join(', ')}).`;
    order.progressText = `0 / ${qty} Paletten eingelagert`;
    targets.forEach((t) => helpers.addZoneMarker(order.markers, t));
    const spots = helpers.spotsAvoiding(targets[0], qty);
    targets.forEach((t, i) => helpers.spawnLoadedPallet(spots[i][0], spots[i][1], t));
  },

  ev_charge(ctx, order) {
    const { world, layout, diff, helpers } = ctx;
    const vehicle = world.vehicles.get('evan-1') || pickVehicle(world, ['evan', 'sweeper']);
    const zone = zoneOf(layout, 'charging', 'quay', 'hall1');
    if (!vehicle || !zone) return false;
    helpers.buildCommon(order, { diff, qty: 1, mult: 1.2, timeLimit: 150 + diff * 20, round: ctx.round, type: order.type });
    order.desc = `Fahre den elektrischen Lieferwagen (${vehicle.def.name}) zur Ladestation „${zone.label}“ und lade ihn 6 Sekunden lang auf (Fahrzeug abstellen).`;
    order.progressText = 'Ladung 0 / 6 s';
    order.markers.push({ id: 'charge', x: zone.x, z: zone.z, r: 4.2, label: 'Ladestation', color: '#22d3ee', kind: 'zone' });
    specialItem(ctx, order, { ...zone, kind: 'charge' }, { vehicleId: vehicle.id });
  },

  cleaning_shift(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'cleanup', 'quay', 'hall1');
    const qty = Math.min(7, 4 + diff);
    const kinds = ['trash_bag', 'paper_ball', 'trash_bag', 'scrap_pile', 'paper_ball', 'trash_bag', 'paper_ball'].slice(0, qty);
    deliverItems(ctx, order, {
      kinds, target,
      timeLimit: 200 + diff * 30 + qty * 7,
      desc: `Reinigungsschicht: Sammle ${qty} Müllstücke ein und bringe sie zur Auffangzone „${target.label}“.`,
      progressText: `0 / ${qty} Müll eingesammelt`,
    });
  },

  machine_repair(ctx, order) {
    const { world, diff, helpers } = ctx;
    const machine = pickMachine(world, ['packer', 'sorter', 'robotarm', 'shredder', 'coldunit', 'charger']);
    if (!machine) return false;
    world.breakMachine(machine.id, 0.45, 'order');
    helpers.buildCommon(order, { diff, qty: 1, mult: 1.4, timeLimit: 200 + diff * 30, round: ctx.round, type: order.type });
    order.desc = `Maschinenstörung! Repariere „${machine.label}“ mit [E] an der Maschine (Elektriker und Mechaniker sind schneller).`;
    order.progressText = '0 / 1 Maschine repariert';
    order.meta.machineId = machine.id;
    order.markers.push({ id: machine.id, x: machine.x, z: machine.z, r: 2.6, label: machine.label, color: '#f97316', kind: 'repair' });
    specialItem(ctx, order, { kind: 'machine_repair', x: machine.x, z: machine.z, r: 2.6, label: machine.label, color: '#f97316' }, { machineId: machine.id });
    return true;
  },

  quality_control(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const stations = layout.zones?.stations ? Object.values(layout.zones.stations) : [];
    const target = isHarbor(layout) ? zoneOf(layout, 'control', 'hall1') : (stations.length ? helpers.pick(stations) : zoneOf(layout, 'admin', 'control'));
    const qty = Math.min(4, 2 + diff);
    const kinds = Array.from({ length: qty }, (_, i) => (i % 2 ? 'parcel_packed' : 'document_box'));
    deliverItems(ctx, order, {
      kinds, target,
      timeLimit: 210 + diff * 30 + qty * 8,
      desc: `Qualitätskontrolle: Prüfe und liefere ${qty} Packstücke an „${target.label}“.`,
      progressText: `0 / ${qty} geprüft`,
    });
  },

  crane_lift(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const harbor = isHarbor(layout);
    const target = harbor ? zoneOf(layout, 'quay_south', 'quay') : zoneOf(layout, 'yard', 'container_yard');
    const qty = 1;
    helpers.buildCommon(order, { diff, qty, mult: 1.5, timeLimit: 230 + diff * 35, round: ctx.round, type: order.type });
    order.desc = harbor
      ? `Kranauftrag: Hebe den Container mit dem Südkran vom Schiff (MS Seeadler) und setze ihn in der Zone „${target.label}“ ab.`
      : `Kranauftrag: Hebe den Kleinstcontainer am Containerhof mit dem Mobilkran in die markierte Zone „${target.label}“.`;
    order.progressText = '0 / 1 Container umgesetzt';
    helpers.addZoneMarker(order.markers, target);
    const spot = harbor ? [-33, 40] : [66, 95];
    const prop = ctx.spawnItem('shipping_container_small', spot[0], spot[1], { y: harbor ? 0.2 + 1.2 + 0.02 : 1.2 + 0.02, yaw: harbor ? 0 : Math.PI / 2, exact: true, noNudge: true });
    if (prop) helpers.addItem(prop, { ...target, kind: 'zone' });
  },

  heavy_transport(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const target = zoneOf(layout, 'garage', 'truck_dock', 'truck_terminal', 'hall1');
    const qty = diff >= 3 ? 2 : 1;
    const kinds = Array.from({ length: qty }, (_, i) => (i % 2 ? 'barrel' : 'heavy_crate'));
    deliverItems(ctx, order, {
      kinds, target,
      mult: 1.35,
      timeLimit: 250 + diff * 40 + qty * 20,
      desc: `Schwerlast: Transportiere ${qty === 1 ? 'die schwere Last' : 'die schweren Lasten'} zu „${target.label}“ – zu zweit tragen oder mit Fahrzeug.`,
      progressText: `0 / ${qty} Schwerlasten geliefert`,
    });
  },

  express_courier(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const stations = layout.zones?.stations ? Object.values(layout.zones.stations) : [];
    const target = isHarbor(layout) ? zoneOf(layout, 'control', 'quay') : (stations.length ? helpers.pick(stations) : zoneOf(layout, 'truck_dock', 'admin'));
    const qty = 2;
    const kinds = ['parcel_sort', 'parcel_sort'];
    deliverItems(ctx, order, {
      kinds, target,
      mult: 1.45,
      timeLimit: 95 + diff * 15,
      desc: `Expresskurier! Liefere 2 dringende Pakete schnellstens an „${target.label}“.`,
      progressText: '0 / 2 Expresspakete zugestellt',
    });
  },

  ship_unload(ctx, order) {
    const { layout, diff, helpers } = ctx;
    if (!isHarbor(layout)) return V2_GENERATORS.container_loading(ctx, order);
    const target = zoneOf(layout, 'quay', 'container_yard');
    helpers.buildCommon(order, { diff, qty: 1, mult: 1.6, timeLimit: 260 + diff * 40, round: ctx.round, type: order.type });
    order.desc = `Lösche das Containerschiff (MS Nordstern): Hebe den Container mit dem Nordkran von Deck und setze ihn in der Kai-Zone „${target.label}“ ab.`;
    order.progressText = '0 / 1 Container gelöscht';
    helpers.addZoneMarker(order.markers, target);
    const prop = ctx.spawnItem('shipping_container_small', -33, -38, { y: 1.42, yaw: 0, exact: true, noNudge: true });
    if (prop) helpers.addItem(prop, { ...target, kind: 'zone' });
    order.markers.push({ id: 'ship_a', x: -33, z: -38, r: 3.2, label: 'Containerschiff', color: '#ef4444', kind: 'zone' });
  },

  quay_transfer(ctx, order) {
    const { layout, diff, helpers } = ctx;
    if (!isHarbor(layout)) return V2_GENERATORS.crane_lift(ctx, order);
    const target = zoneOf(layout, 'quay_south', 'quay');
    helpers.buildCommon(order, { diff, qty: 1, mult: 1.6, timeLimit: 260 + diff * 40, round: ctx.round, type: order.type });
    order.desc = `Kai-Umschlag: Hebe den Container mit dem Südkran vom Schiff (MS Seeadler) und setze ihn in der Zone „${target.label}“ ab.`;
    order.progressText = '0 / 1 Container umgeschlagen';
    helpers.addZoneMarker(order.markers, target);
    const prop = ctx.spawnItem('shipping_container_small', -33, 40, { y: 1.42, yaw: 0, exact: true, noNudge: true });
    if (prop) helpers.addItem(prop, { ...target, kind: 'zone' });
  },

  giga_chain(ctx, order) {
    const { layout, diff, helpers } = ctx;
    const harbor = isHarbor(layout);
    const stages = harbor
      ? [
        { target: zoneOf(layout, 'hall1', 'hall2'), kinds: ['box_medium', 'box_medium'], label: 'Annahme & Bereitstellen in Halle 1' },
        { target: zoneOf(layout, 'hall2', 'hall1'), kinds: ['parcel_packed', 'parcel_packed'], label: 'Kontrolle & Verpacken in Halle 2' },
        { target: zoneOf(layout, 'truck_terminal', 'hall1'), kinds: ['box_large'], label: 'Bereitstellung im LKW-Terminal' },
        { target: zoneOf(layout, 'quay', 'quay_south'), kinds: ['box_medium', 'box_medium'], label: 'Verladung am Kai' },
      ]
      : [
        { target: zoneOf(layout, 'production', 'sorting'), kinds: ['box_medium', 'box_medium'], label: 'Ware in die Produktion bringen' },
        { target: zoneOf(layout, 'sorting', 'packing', 'canteen'), kinds: ['parcel_packed', 'parcel_packed'], label: 'Kontrolle & Verpackung' },
        { target: zoneOf(layout, 'asrs', 'storage'), kinds: ['pallet'], label: 'Palette im Hochregal bereitstellen' },
        { target: zoneOf(layout, 'truck_dock', 'stations'), kinds: ['box_medium', 'box_medium'], label: 'Lieferung verladen' },
      ];
    if (stages.some((s) => !s.target)) return false;
    const labels = stages.map((s, i) => `${i + 1}. ${s.label}`);
    helpers.buildCommon(order, { diff, qty: stages.length, mult: 2.2, timeLimit: 480 + diff * 60, round: ctx.round, type: order.type, titleSuffix: ' – Komplettkette' });
    order.desc = `Großauftrag in ${stages.length} Etappen – jeder kann unterschiedliche Aufgaben übernehmen: ${labels.join(' → ')}.`;
    order.progressText = `Etappe 1 / ${stages.length}: ${stages[0].label}`;
    order.meta.chain = true;
    order.meta.stageIndex = 0;
    order.meta.stageCount = stages.length;
    order.meta.stageLabels = stages.map((s) => s.label);
    order.markers = [];
    stages.forEach((s, idx) => {
      helpers.addZoneMarker(order.markers, s.target);
      const isPalletStage = s.kinds[0] === 'pallet';
      if (isPalletStage) {
        const spots = helpers.spotsAvoiding(s.target, 1);
        const [x, z] = spots[0];
        const pallet = ctx.spawnItem('pallet', x, z, { yaw: 0 });
        if (pallet) {
          helpers.addItem(pallet, { ...s.target, kind: 'zone' }, { pallet: true, stage: idx });
          pallet.stage = idx;
          const w = ctx.world;
          const p = w.getProp(pallet.id);
          if (p) {
            for (const [lx, lz] of [[-0.28, 0], [0.28, 0.02]]) {
              const wp = { x: p.x + lx, z: p.z + lz };
              const cargo = ctx.spawnItem('box_small', wp.x, wp.z, { y: p.y + 0.07 + 0.2, exact: true, noNudge: true, variant: 1 });
              if (cargo) cargo.palletCargoOf = p.id;
            }
          }
        }
      } else {
        const spots = helpers.spotsAvoiding(s.target, s.kinds.length);
        s.kinds.forEach((kind, i) => {
          const [x, z] = spots[i % spots.length];
          const prop = ctx.spawnItem(kind, x, z, { yaw: helpers.rand(-0.5, 0.5) });
          if (prop) helpers.addItem(prop, { ...s.target, kind: 'zone' }, { stage: idx });
        });
      }
    });
    order.markers = stages.map((s, idx) => ({ id: `chain-${idx}`, x: s.target.x, z: s.target.z, r: s.target.r, label: `${idx + 1}. ${s.target.label}`, color: COLORS[idx % COLORS.length], kind: 'zone' }));
  },
};

export const V2_ORDER_TYPES_IMPLEMENTED = Object.freeze(Object.keys(V2_GENERATORS));

/** Erzeugt einen V2-Auftrag. Gibt false zurück, wenn der Typ nicht (auf dieser Karte) erzeugbar ist. */
export function generateV2Order(ctx, order) {
  const fn = V2_GENERATORS[order.type];
  if (!fn) return false;
  const res = fn(ctx, order);
  return res !== false;
}
