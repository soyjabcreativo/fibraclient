export interface ParroquiaData {
  name: string;
  ciudad: string;
  sectores: string[];
}

export interface MunicipioData {
  name: string;
  ciudades: string[];
  parroquias: ParroquiaData[];
}

/**
 * División político-territorial oficial del Estado Delta Amacuro, Venezuela
 * (Municipios, Ciudades/Localidades, Parroquias y Sectores principales).
 */
export const DELTA_AMACURO_GEO: MunicipioData[] = [
  {
    name: 'Tucupita',
    ciudades: ['Tucupita', 'Paloma', 'La Horqueta', 'San Rafael', 'Carapal de Guara'],
    parroquias: [
      {
        name: 'San José',
        ciudad: 'Tucupita',
        sectores: [
          'Casco Central',
          'Paseo Mánamo',
          'El Puerto',
          'Calle Bolívar',
          'Calle Pativilca',
          'Calle Petión',
          'Calle Tucupita',
          'Calle Centurión',
          'Calle Dalla Costa',
          'Sector Libertad',
          'Brisas del Orinoco',
          'San Miguel Arcángel',
        ],
      },
      {
        name: 'Leonardo Ruiz Pineda',
        ciudad: 'Tucupita',
        sectores: [
          'Urb. Leonardo Ruiz Pineda',
          'Urb. Alexis Marcano I',
          'Urb. Alexis Marcano II',
          'Deltaven I',
          'Deltaven II',
          'Deltaven III',
          'El Torno',
          'Santa Cruz',
          'Los Cocos',
          'Los Cedros',
          'Villa Mánamo',
          'Los Almendrones',
          'Los Chaguaramos',
          'Sector Bolivariano',
          'Loma Linda',
          'Jerusalén',
          'Zona Franca',
          'Barrio Libertad',
          'Las Juajuas',
        ],
      },
      {
        name: 'Monseñor Argimiro García',
        ciudad: 'Tucupita',
        sectores: [
          'Urb. Delfín Mendoza',
          'Terminal de Pasajeros',
          'Barrio La Guardia Izquierda',
          'Calle Amacuro',
          'Sector El Samán',
          'Sector La Floresta',
          'Villa Esperanza',
          'Brisas del Este',
        ],
      },
      {
        name: 'José Vidal Marcano',
        ciudad: 'Tucupita',
        sectores: [
          'Urb. Hacienda del Medio',
          'Hacienda del Medio Sector I',
          'Hacienda del Medio Sector II',
          'Hacienda del Medio Sector III',
          'Vía Nacional Tucupita',
          'Sector Los Güires',
          'El Zamuro',
          'Agua Negra',
        ],
      },
      {
        name: 'Mariscal Antonio José de Sucre',
        ciudad: 'Paloma',
        sectores: [
          'Paloma Centro',
          'Cruce de Paloma',
          'Carretera Nacional Vía Maturín',
          'Comunidad Yakariyene',
          'Sector Las Mulas',
          'Sector La Manga',
          'Sector El Caño',
        ],
      },
      {
        name: 'Virgen del Valle',
        ciudad: 'La Horqueta',
        sectores: [
          'La Horqueta Centro',
          'Sector El Cierre',
          'Sector Volcán',
          'Sector Cocuina',
          'Vía La Horqueta',
        ],
      },
      {
        name: 'San Rafael',
        ciudad: 'San Rafael',
        sectores: [
          'San Rafael Centro',
          'Calle Principal San Rafael',
          'Sector La Ribera',
          'Sector Sabana de San Rafael',
        ],
      },
      {
        name: 'Juan Millán',
        ciudad: 'Carapal de Guara',
        sectores: [
          'Carapal de Guara Centro',
          'Sector Bajo Delta',
          'Isla de Guara',
          'Sector Ribereño',
        ],
      },
    ],
  },
  {
    name: 'Casacoima',
    ciudades: ['Sierra Imataca', 'El Triunfo', 'Piacoa', 'Santa Catalina'],
    parroquias: [
      {
        name: 'Imataca',
        ciudad: 'Sierra Imataca',
        sectores: [
          'Sierra Imataca Centro',
          'Sector La Lucha',
          'Reserva Forestal Imataca',
          'Calle Principal Sierra Imataca',
          'Sector El Calvario',
        ],
      },
      {
        name: 'Manuel Piar',
        ciudad: 'El Triunfo',
        sectores: [
          'El Triunfo Sector I',
          'El Triunfo Sector II',
          'Barrio Libertador Sector I',
          'Barrio Libertador Sector II',
          'Brisas del Río',
          'Calle Libertador',
          'Calle José Félix Ribas',
          'Calle Simón Rodríguez',
          'Calle Sucre',
        ],
      },
      {
        name: 'Juan Bautista Arismendi',
        ciudad: 'Piacoa',
        sectores: [
          'Piacoa Centro',
          'Muelle de Piacoa',
          'Orillas del Orinoco',
          'Sector Agrícola Piacoa',
        ],
      },
      {
        name: 'Rómulo Gallegos',
        ciudad: 'Santa Catalina',
        sectores: [
          'Santa Catalina Centro',
          'Sector Puerto Santa Catalina',
          'Castillos de Guayana (Límite)',
        ],
      },
    ],
  },
  {
    name: 'Pedernales',
    ciudades: ['Pedernales', 'Capure'],
    parroquias: [
      {
        name: 'Pedernales',
        ciudad: 'Pedernales',
        sectores: [
          'Pedernales Centro',
          'El Muelle',
          'Calle Bolívar',
          'Sector La Playa',
          'Sector Costero Golfo de Paria',
        ],
      },
      {
        name: 'Luis Beltrán Prieto Figueroa',
        ciudad: 'Capure',
        sectores: [
          'Capure Centro',
          'Sector Puerto Capure',
          'Sector Pescadores',
          'Vía Capure',
        ],
      },
    ],
  },
  {
    name: 'Antonio Díaz',
    ciudades: [
      'Curiapo',
      'Manoa',
      'Boca de Cuyubini',
      'Araguabisi',
      'San Francisco de Guayo',
      'Araguaimujo',
    ],
    parroquias: [
      {
        name: 'Curiapo',
        ciudad: 'Curiapo',
        sectores: ['Curiapo Centro', 'Muelle de Curiapo', 'Sector Warao Curiapo'],
      },
      {
        name: 'Almirante Luis Brión',
        ciudad: 'Manoa',
        sectores: ['Manoa Centro', 'Sector Caño Manoa'],
      },
      {
        name: 'Francisco Aniceto Lugo',
        ciudad: 'Boca de Cuyubini',
        sectores: ['Boca de Cuyubini Centro', 'Sector Ribereño Cuyubini'],
      },
      {
        name: 'Manuel Renaud',
        ciudad: 'Araguabisi',
        sectores: ['Araguabisi Centro', 'Comunidad Araguabisi'],
      },
      {
        name: 'Padre Barral',
        ciudad: 'San Francisco de Guayo',
        sectores: ['San Francisco de Guayo Centro', 'Misión de Guayo', 'Sector Caño Guayo'],
      },
      {
        name: 'Santos de Abelgas',
        ciudad: 'Araguaimujo',
        sectores: ['Araguaimujo Centro', 'Misión de Araguaimujo', 'Sector Caño Araguaimujo'],
      },
    ],
  },
];

export function formatDeltaAmacuroAddress(parts: {
  municipio: string;
  ciudad: string;
  parroquia: string;
  sector: string;
  direccionExacta: string;
}): string {
  const base = [
    parts.sector ? `Sector ${parts.sector}` : '',
    parts.parroquia ? `Parroquia ${parts.parroquia}` : '',
    parts.ciudad,
    parts.municipio && parts.municipio !== parts.ciudad ? `Mcpo. ${parts.municipio}` : '',
    'Delta Amacuro',
  ]
    .filter(Boolean)
    .join(', ');

  const ref = parts.direccionExacta.trim();
  return ref ? `${base} — Ref: ${ref}` : base;
}
