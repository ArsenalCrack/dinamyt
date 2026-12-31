/**
 * El rol general, traducido a cada app.
 *
 * Se prueba aparte porque el fallo que lo motivó **no daba ningún error**: se
 * le ponía `maestro` a alguien en el portal, en Campeonatos aparecía como
 * maestro, y en Membresías seguía siendo alumno. Nada fallaba, nada se
 * registraba; el rol se caía a `null` de camino porque `ROLES_MEMBRESIAS` no
 * tiene la palabra `maestro`, y la ficha nacía con el valor por defecto.
 *
 * Un caso por app y por rol es barato; descubrirlo otra vez en producción, no.
 */

import {
  ordenarPorRango,
  papelEnAcademy,
  propiosDeCampeonatos,
  rolGeneralDesdeCampeonatos,
  rolGeneralDesdeMembresias,
  rolParaApp,
  rolPrincipal,
  rolesCampeonatosDelPase,
  rolesParaApp,
} from './roles-por-app';

describe('El rol general traducido a Membresías', () => {
  it('el maestro del dojang es el dueño de su club', () => {
    // ESTE es el caso que faltaba. Antes daba `null` y la ficha nacía alumno.
    expect(rolParaApp('membresias', null, 'maestro')).toBe('owner');
  });

  it('quien administra la organización también', () => {
    expect(rolParaApp('membresias', null, 'admin')).toBe('owner');
  });

  it('el coach es el auxiliar', () => {
    expect(rolParaApp('membresias', null, 'coach')).toBe('staff');
  });

  it('el competidor es el alumno, que es la misma persona', () => {
    expect(rolParaApp('membresias', null, 'competitor')).toBe('student');
  });

  it('los que ya se llaman igual pasan tal cual', () => {
    expect(rolParaApp('membresias', null, 'staff')).toBe('staff');
    expect(rolParaApp('membresias', null, 'guardian')).toBe('guardian');
    expect(rolParaApp('membresias', null, 'student')).toBe('student');
  });

  it('el juez no es nada dentro de un club, y no se inventa', () => {
    // Forzarlo a `student` sería degradar al azar a alguien de la federación.
    expect(rolParaApp('membresias', null, 'judge')).toBeNull();
  });
});

describe('El rol propio de la app manda sobre el general', () => {
  it('si alguien lo puso a mano, no se pisa', () => {
    expect(rolParaApp('membresias', 'staff', 'maestro')).toBe('staff');
    expect(rolParaApp('campeonatos', 'judge', 'maestro')).toBe('judge');
  });
});

describe('Campeonatos no gana roles con esto', () => {
  it('sigue reconociendo los suyos', () => {
    expect(rolParaApp('campeonatos', null, 'maestro')).toBe('maestro');
    expect(rolParaApp('campeonatos', null, 'judge')).toBe('judge');
  });

  it('el alumno entra como competidor, que NO abre la consola', () => {
    expect(rolParaApp('campeonatos', null, 'student')).toBe('competitor');
  });

  it('el dueño sigue sin abrir la consola', () => {
    // A propósito: traducir `owner → maestro` metería en la consola, de un
    // despliegue para otro, a gente que hoy no entra. Una ampliación de
    // permisos no se cuela de propina en el arreglo de otra cosa (§4.13).
    expect(rolParaApp('campeonatos', null, 'owner')).toBeNull();
  });
});

describe('Academy', () => {
  it('el coach enseña', () => {
    expect(rolParaApp('academy', null, 'coach')).toBe('teacher');
  });

  it('el dueño y el maestro administran: los dos gestionan el club', () => {
    expect(rolParaApp('academy', null, 'owner')).toBe('admin');
    // Quien funda su club en el portal entra como `maestro`: sin esto, ese
    // club se queda sin nadie que administre Academy.
    expect(rolParaApp('academy', null, 'maestro')).toBe('admin');
  });

  it('el alumno, el competidor y el miembro a secas aprenden', () => {
    for (const rol of ['student', 'competitor', 'member'])
      expect(rolParaApp('academy', null, rol)).toBe('student');
  });

  it('el papel puesto a mano manda, si es uno de los de Academy', () => {
    const papel = (roleAcademy: string | null, role = 'student') =>
      papelEnAcademy({ role, roleAcademy });
    expect(papel('teacher')).toBe('teacher');
    // Uno que Academy no conoce tumbaría la copia del club entero.
    expect(papel('maestro')).toBe('student');
    expect(papel('maestro', 'guardian')).toBeNull();
    expect(papelEnAcademy(undefined)).toBeNull();
  });
});

describe('Sin rol general no hay nada que traducir', () => {
  it('devuelve null en vez de un valor por defecto', () => {
    expect(rolParaApp('membresias', null, null)).toBeNull();
    expect(rolParaApp('membresias', null, '')).toBeNull();
  });

  it('un rol desconocido tampoco se adivina', () => {
    expect(rolParaApp('membresias', null, 'sensei')).toBeNull();
  });
});

describe('El camino de vuelta: Membresías da de alta en un club', () => {
  it('los tres roles que el maestro reparte existen igual aquí', () => {
    expect(rolGeneralDesdeMembresias('student')).toBe('student');
    expect(rolGeneralDesdeMembresias('staff')).toBe('staff');
    // El acudiente faltaba en el catálogo de CLUB y su alta daba 400.
    expect(rolGeneralDesdeMembresias('guardian')).toBe('guardian');
  });

  it('`owner` NO viaja por esa puerta', () => {
    // El dueño de un club no se da de alta desde el formulario de alumnos, y
    // repartir el mando de un club por una ruta de servidor a servidor no es
    // algo que deba poder pasar.
    expect(rolGeneralDesdeMembresias('owner')).toBeNull();
  });

  it('lo que no se reconoce se rechaza, no se adivina', () => {
    expect(rolGeneralDesdeMembresias('sensei')).toBeNull();
    expect(rolGeneralDesdeMembresias('')).toBeNull();
  });
});

/**
 * Las tres puertas de entrada de un club, sin escribir un solo rol por app.
 *
 * El portal ofrecía «Alumno / Auxiliar / Acudiente» y, además del rol general,
 * mandaba el de Membresías. Eso dejaba una EXCEPCIÓN escrita en `role_membresias`
 * para todo el que entraba: se le marcaba con una insignia que las demás
 * personas no tenían, y mientras esa columna estuviera puesta, cambiarle el rol
 * general después no cambiaba nada.
 *
 * Dejó de mandarse porque **no hacía falta**, y esto es lo que lo demuestra:
 * traducido da lo mismo. Si algún día alguien toca la tabla de traducción, esta
 * prueba es la que avisa de que la puerta de entrada cambió de significado sin
 * que nadie lo pidiera.
 */
describe('Entrar a un club sin excepciones por app', () => {
  it('los tres roles de entrada se traducen solos a Membresías', () => {
    expect(rolParaApp('membresias', null, 'student')).toBe('student');
    expect(rolParaApp('membresias', null, 'staff')).toBe('staff');
    expect(rolParaApp('membresias', null, 'guardian')).toBe('guardian');
  });

  // El acudiente entraba con el general `coach` y se corregía a mano. Aparte de
  // obligar a mandar el rol de app, `coach` abre la consola de Campeonatos: el
  // acudiente de un menor podía entrar a la mesa de control de un torneo.
  it('un acudiente no es un coach, y no toca Campeonatos', () => {
    expect(rolParaApp('membresias', null, 'coach')).toBe('staff');
    expect(rolParaApp('campeonatos', null, 'guardian')).toBeNull();
    expect(rolParaApp('academy', null, 'guardian')).toBeNull();
  });
});

/**
 * Varios papeles a la vez en Campeonatos (F1 de `PLAN-CAMPEONATOS.md`).
 *
 * La regla es una: los papeles se SUMAN. Lo que se prueba aquí es que sumar no
 * cambie nada para quien tiene uno solo —que hoy es todo el mundo— y que el
 * singular que sigue leyendo Campeonatos salga igual que antes.
 */
describe('Campeonatos: varios papeles a la vez', () => {
  it('el miembro a secas es competidor, que NO abre la consola', () => {
    // Competir es el papel que tiene todo el mundo (§2.1 del plan). Y no abre
    // nada: `competitor` no está entre los que operan un campeonato.
    expect(rolParaApp('campeonatos', null, 'member')).toBe('competitor');
  });

  it('la lista propia sale de mayor a menor rango', () => {
    expect(
      rolesParaApp('campeonatos', ['competitor', 'judge', 'maestro'], 'student'),
    ).toEqual(['maestro', 'judge', 'competitor']);
  });

  it('sin lista propia se traduce el general, en lista de uno', () => {
    expect(rolesParaApp('campeonatos', [], 'student')).toEqual(['competitor']);
    expect(rolesParaApp('campeonatos', null, 'maestro')).toEqual(['maestro']);
  });

  it('quien no es nada allí lleva una lista vacía, no un papel inventado', () => {
    expect(rolesParaApp('campeonatos', [], 'owner')).toEqual([]);
    expect(rolesParaApp('campeonatos', null, 'guardian')).toEqual([]);
  });

  it('lo repetido cuenta una vez', () => {
    expect(ordenarPorRango('campeonatos', ['judge', 'judge', '', null])).toEqual([
      'judge',
    ]);
  });

  it('lo que no se conoce va al final: no se tira en silencio', () => {
    expect(ordenarPorRango('campeonatos', ['sensei', 'judge'])).toEqual([
      'judge',
      'sensei',
    ]);
  });

  it('el principal es el de mayor rango, o nadie', () => {
    expect(rolPrincipal('campeonatos', ['judge', 'maestro'])).toBe('maestro');
    // `coach` va por encima de `judge`: en Campeonatos se traduce a maestro.
    expect(rolPrincipal('campeonatos', ['judge', 'coach'])).toBe('coach');
    expect(rolPrincipal('campeonatos', [])).toBeNull();
  });

  it('una fila escrita antes de F1 —solo el singular— sigue contando', () => {
    // Es lo que escriben las puertas de un solo papel: invitar, aceptar una
    // solicitud, readmitir una baja vieja. Sin esto, perderían su papel.
    expect(
      propiosDeCampeonatos({ roleCampeonatos: 'judge', rolesCampeonatos: [] }),
    ).toEqual(['judge']);
    expect(
      propiosDeCampeonatos({ roleCampeonatos: 'judge', rolesCampeonatos: null }),
    ).toEqual(['judge']);
  });

  it('pero la lista manda sobre el singular', () => {
    expect(
      propiosDeCampeonatos({
        roleCampeonatos: 'maestro',
        rolesCampeonatos: ['maestro', 'judge'],
      }),
    ).toEqual(['maestro', 'judge']);
  });

  it('el pase suma los papeles de TODOS sus clubes', () => {
    // El caso real: maestro de su club, juez de la federación. Dos filas.
    expect(
      rolesCampeonatosDelPase([{ role: 'maestro' }, { role: 'judge' }]),
    ).toEqual(['maestro', 'judge']);
  });

  it('quien no es nada en ningún club no lleva nada', () => {
    expect(
      rolesCampeonatosDelPase([{ role: 'owner' }, { role: 'guardian' }]),
    ).toEqual([]);
    expect(rolesCampeonatosDelPase([])).toEqual([]);
  });

  it('un papel que aparece en dos clubes cuenta una vez', () => {
    expect(
      rolesCampeonatosDelPase([{ role: 'student' }, { role: 'competitor' }]),
    ).toEqual(['competitor']);
  });
});

describe('rolGeneralDesdeCampeonatos · el alta que pide Campeonatos', () => {
  it('el juez entra como `judge`, se llame como se llame', () => {
    expect(rolGeneralDesdeCampeonatos('juez')).toBe('judge');
    expect(rolGeneralDesdeCampeonatos(' judge ')).toBe('judge');
  });

  it('nada más viaja por aquí: ni maestro, ni admin, ni dueño', () => {
    for (const rol of ['maestro', 'admin', 'owner', 'coach', 'student', '']) {
      expect(rolGeneralDesdeCampeonatos(rol)).toBeNull();
    }
  });
});
