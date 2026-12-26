/**
 * El borrador del editor de cinturones: que guardar sin tocar nada no cambie
 * nada, y que no salga hacia el servidor algo que va a rechazar.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  aBorrador,
  aCambios,
  enlaceSeguro,
  gradoNuevo,
  moverGrado,
  revisarBorrador,
  type GradoBorrador,
} from './catalogo-borrador.ts';
import type { ListaGrados } from './catalogo.ts';

const lista: ListaGrados = {
  id: 'lista',
  artId: 'hapkido',
  ownerOrgId: null,
  name: 'Hapkido',
  sourceLabel: 'DINAMYT',
  sourceUrl: 'https://example.invalid/reglamento',
  sourceEdition: null,
  sourceScope: null,
  sourceNotes: 'Notas',
  isPublished: true,
  revision: 3,
  grades: [
    {
      id: 'verde',
      name: 'Verde',
      family: 'local',
      number: null,
      color: '#3ecf8e',
      secondaryColor: null,
      pattern: 'solid',
      competitionGroup: 'INTERMEDIO',
    },
    {
      id: 'verde-azul',
      name: 'Verde/Azul',
      family: 'kup',
      number: 5,
      color: '#3ecf8e',
      secondaryColor: '#2266ff',
      pattern: 'bicolor',
      competitionGroup: 'INTERMEDIO',
    },
  ],
};
const con = (...grados: Partial<GradoBorrador>[]) => ({
  campos: aBorrador(lista).campos,
  grados: grados.map((g, i) => ({ ...gradoNuevo(`nuevo-${i}`), name: `Grado ${i}`, ...g })),
});

test('abrir una lista y guardarla sin tocarla manda lo mismo que había', () => {
  const { name, sourceLabel, sourceUrl, sourceEdition, sourceScope, sourceNotes, grades } = lista;
  assert.deepEqual(aCambios(aBorrador(lista), { publicar: true, conGrupos: true }), {
    name,
    sourceLabel,
    sourceUrl,
    sourceEdition,
    sourceScope,
    sourceNotes,
    isPublished: true,
    // Sin puestos: el servidor los saca del orden.
    grades,
  });
  assert.deepEqual(revisarBorrador(aBorrador(lista)), {});
});

test('un grado nuevo va sin id, y los campos vacíos van como nulos', () => {
  const borrador = con({ name: ' Blanco ' });
  borrador.campos.sourceLabel = '   ';
  const cambios = aCambios(borrador, { publicar: false, conGrupos: false });
  assert.equal(cambios.sourceLabel, null);
  assert.deepEqual(cambios.grades, [
    {
      name: 'Blanco',
      family: 'local',
      number: null,
      color: '#ffffff',
      secondaryColor: null,
      pattern: 'solid',
      competitionGroup: null,
    },
  ]);
});

test('volver a un solo color suelta el segundo, y sin reglamento no hay grupos', () => {
  const [grado] = aCambios(
    con({ secondaryColor: '#2266ff', pattern: 'solid', competitionGroup: 'NEGRO' }),
    { publicar: false, conGrupos: false },
  ).grades;
  assert.equal(grado.secondaryColor, null);
  assert.equal(grado.competitionGroup, null);
});

test('señala cada campo que falla, en el orden de la pantalla', () => {
  const borrador = con({ name: '' }, { name: 'Verde' }, { name: ' verde ' }, { numero: '101' });
  borrador.campos.name = ' ';
  borrador.campos.sourceUrl = 'javascript:alert(1)';
  assert.deepEqual(Object.entries(revisarBorrador(borrador)), [
    ['name', 'catalog.errorNombre'],
    ['sourceUrl', 'catalog.errorUrl'],
    ['nuevo-0.name', 'catalog.errorGradoNombre'],
    ['nuevo-2.name', 'catalog.errorGradoDuplicado'],
    ['nuevo-3.numero', 'catalog.errorNumero'],
  ]);
});

test('el número es opcional y entero, del 1 al 100', () => {
  const falla = (numero: string) => 'nuevo-0.numero' in revisarBorrador(con({ numero }));
  for (const bueno of ['', '1', '9', '10', '100']) assert.equal(falla(bueno), false, bueno);
  for (const malo of ['0', '-1', '1.5', '101', '1e1', '007']) assert.equal(falla(malo), true, malo);
});

test('mover un grado lo cambia con su vecino; en los extremos no se sale', () => {
  const { grados } = con({}, {}, {});
  const orden = (lista: GradoBorrador[]) => lista.map((g) => g.clave.at(-1)).join('');
  assert.equal(orden(moverGrado(grados, 0, 1)), '102');
  assert.equal(orden(moverGrado(grados, 2, -1)), '021');
  assert.equal(orden(moverGrado(grados, 0, -1)), '012');
  assert.equal(orden(moverGrado(grados, 2, 1)), '012');
  assert.equal(orden(grados), '012');
});

test('solo se enlaza a http y https', () => {
  assert.equal(enlaceSeguro('https://example.invalid/a'), 'https://example.invalid/a');
  for (const malo of [null, '', 'javascript:alert(1)', 'data:text/html,x', 'no es un enlace']) {
    assert.equal(enlaceSeguro(malo), undefined);
  }
});
