import type { Arte } from '@dinamyt/membresias-db';

/**
 * Las cinco artes del catálogo de DINAMYT, para el club que no tiene portal.
 *
 * Con portal no se usan: allí vive el catálogo, y sus avisos traen los grados.
 * Son las mismas plantillas, con los mismos ids, de su migración 0025. De dónde
 * sale cada una está en `docs/multiarte/referencias.md` de aquel repositorio:
 * aquí no se añade ni se corrige un grado sin cambiarlo antes allí.
 */

const BLANCO = '#f3f1e8';
const AMARILLO = '#f5d020';
const NARANJA = '#f28c28';
const VERDE = '#3ecf8e';
const AZUL = '#2266ff';
const ROJO = '#e8002a';
const MARRON = '#7b4b2a';
const NEGRO = '#1a1a1a';

/** Nombre y color; con dos colores, también cómo se combinan. */
type Fila = [name: string, color: string, secondaryColor?: string, pattern?: string];

const danes = (hasta: number): Fila[] =>
  Array.from({ length: hasta }, (_, i) => [`${i + 1}.º dan`, NEGRO]);

/** `n` es el número del arte en el catálogo: de él salen los ids. */
const plantilla = (n: number, slug: string, name: string, filas: Fila[]): Arte => ({
  slug,
  name,
  grades: filas.map(([nombre, color, secondaryColor = null, pattern = 'solid'], i) => ({
    id: `c1000000-0000-4000-8000-0000000${n}${String(i + 1).padStart(4, '0')}`,
    name: nombre,
    sortOrder: i + 1,
    color,
    secondaryColor,
    pattern,
  })),
});

export const PLANTILLAS: Arte[] = [
  plantilla(1, 'hapkido', 'Hapkido', [
    ['Blanco', BLANCO],
    ['Amarillo', AMARILLO],
    ['Naranja', NARANJA],
    ['Naranja/Verde', NARANJA, VERDE, 'bicolor'],
    ['Verde', VERDE],
    ['Verde/Azul', VERDE, AZUL, 'bicolor'],
    ['Azul', AZUL],
    ['Rojo', ROJO],
    ['Marrón', MARRON],
    ['Marrón/Negro', MARRON, NEGRO, 'bicolor'],
    ['Negro', NEGRO],
  ]),
  plantilla(2, 'taekwondo', 'Taekwondo', [
    ['10.º kup', BLANCO],
    ['9.º kup', BLANCO, AMARILLO, 'stripe'],
    ['8.º kup', AMARILLO],
    ['7.º kup', AMARILLO, VERDE, 'stripe'],
    ['6.º kup', VERDE],
    ['5.º kup', VERDE, AZUL, 'stripe'],
    ['4.º kup', AZUL],
    ['3.º kup', AZUL, ROJO, 'stripe'],
    ['2.º kup', ROJO],
    ['1.º kup', ROJO, NEGRO, 'stripe'],
    ['1.º poom', ROJO, NEGRO, 'bicolor'],
    ['2.º poom', ROJO, NEGRO, 'bicolor'],
    ['3.º poom', ROJO, NEGRO, 'bicolor'],
    ...danes(9),
  ]),
  plantilla(3, 'kickboxing', 'Kickboxing', [
    ['Blanco', BLANCO],
    ['Amarillo', AMARILLO],
    ['Naranja', NARANJA],
    ['Verde', VERDE],
    ['Azul', AZUL],
    ['Marrón', MARRON],
    ...danes(7),
  ]),
  plantilla(4, 'karate', 'Karate', [
    ['6.º kyu', BLANCO],
    ['5.º kyu', AMARILLO],
    ['4.º kyu', NARANJA],
    ['3.º kyu', VERDE],
    ['2.º kyu', AZUL],
    ['1.º kyu', MARRON],
    ...danes(10),
  ]),
  plantilla(5, 'judo', 'Judo', [
    ['Blanco', BLANCO],
    ['5.º kyu', AMARILLO],
    ['4.º kyu', NARANJA],
    ['3.º kyu', VERDE],
    ['2.º kyu', AZUL],
    ['1.º kyu', MARRON],
    ...danes(5),
    ['6.º dan', ROJO, BLANCO, 'bands'],
    ['7.º dan', ROJO, BLANCO, 'bands'],
    ['8.º dan', ROJO, BLANCO, 'bands'],
    ['9.º dan', ROJO],
    ['10.º dan', ROJO],
  ]),
];
