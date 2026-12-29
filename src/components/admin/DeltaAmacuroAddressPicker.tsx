import { useEffect, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import {
  DELTA_AMACURO_GEO,
  formatDeltaAmacuroAddress,
} from '../../data/deltaAmacuro.ts';

interface DeltaAmacuroAddressPickerProps {
  onChange: (fullAddress: string) => void;
}

const OTHER_SECTOR_VALUE = '__otro__';

export function DeltaAmacuroAddressPicker({ onChange }: DeltaAmacuroAddressPickerProps) {
  const [municipioName, setMunicipioName] = useState(DELTA_AMACURO_GEO[0].name);
  const [ciudad, setCiudad] = useState(DELTA_AMACURO_GEO[0].ciudades[0]);
  const [parroquiaName, setParroquiaName] = useState(DELTA_AMACURO_GEO[0].parroquias[0].name);
  const [sectorChoice, setSectorChoice] = useState(
    DELTA_AMACURO_GEO[0].parroquias[0].sectores[0],
  );
  const [customSector, setCustomSector] = useState('');
  const [direccionExacta, setDireccionExacta] = useState('');

  const municipio = useMemo(
    () => DELTA_AMACURO_GEO.find((m) => m.name === municipioName) ?? DELTA_AMACURO_GEO[0],
    [municipioName],
  );

  const availableParroquias = useMemo(() => {
    const byCity = municipio.parroquias.filter((p) => p.ciudad === ciudad);
    return byCity.length > 0 ? byCity : municipio.parroquias;
  }, [municipio, ciudad]);

  const parroquia = useMemo(
    () =>
      availableParroquias.find((p) => p.name === parroquiaName) ?? availableParroquias[0],
    [availableParroquias, parroquiaName],
  );

  const effectiveSector =
    sectorChoice === OTHER_SECTOR_VALUE ? customSector.trim() : sectorChoice;

  const fullAddress = useMemo(
    () =>
      formatDeltaAmacuroAddress({
        municipio: municipio.name,
        ciudad,
        parroquia: parroquia.name,
        sector: effectiveSector,
        direccionExacta,
      }),
    [municipio.name, ciudad, parroquia.name, effectiveSector, direccionExacta],
  );

  useEffect(() => {
    onChange(fullAddress);
  }, [fullAddress, onChange]);

  const handleMunicipioChange = (nextMuni: string) => {
    const found = DELTA_AMACURO_GEO.find((m) => m.name === nextMuni) ?? DELTA_AMACURO_GEO[0];
    setMunicipioName(found.name);
    const nextCity = found.ciudades[0];
    setCiudad(nextCity);
    const nextParroquias = found.parroquias.filter((p) => p.ciudad === nextCity);
    const firstP = nextParroquias[0] ?? found.parroquias[0];
    setParroquiaName(firstP.name);
    setSectorChoice(firstP.sectores[0] ?? OTHER_SECTOR_VALUE);
    setCustomSector('');
  };

  const handleCiudadChange = (nextCity: string) => {
    setCiudad(nextCity);
    const matching = municipio.parroquias.filter((p) => p.ciudad === nextCity);
    const firstP = matching[0] ?? municipio.parroquias[0];
    setParroquiaName(firstP.name);
    setSectorChoice(firstP.sectores[0] ?? OTHER_SECTOR_VALUE);
    setCustomSector('');
  };

  const handleParroquiaChange = (nextParroquia: string) => {
    setParroquiaName(nextParroquia);
    const found =
      availableParroquias.find((p) => p.name === nextParroquia) ?? availableParroquias[0];
    setSectorChoice(found.sectores[0] ?? OTHER_SECTOR_VALUE);
    setCustomSector('');
  };

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <MapPin className="w-3.5 h-3.5 text-blue-600" />
          <span>Ubicación · Estado Delta Amacuro</span>
        </div>
        <span className="text-[11px] text-slate-500">Selección automática</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Municipio *
          </label>
          <select
            required
            value={municipioName}
            onChange={(e) => handleMunicipioChange(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            {DELTA_AMACURO_GEO.map((m) => (
              <option key={m.name} value={m.name}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Ciudad / Localidad *
          </label>
          <select
            required
            value={ciudad}
            onChange={(e) => handleCiudadChange(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            {municipio.ciudades.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Parroquia *
          </label>
          <select
            required
            value={parroquia.name}
            onChange={(e) => handleParroquiaChange(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            {availableParroquias.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Sector / Urbanización *
          </label>
          <select
            required
            value={sectorChoice}
            onChange={(e) => setSectorChoice(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            {parroquia.sectores.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            <option value={OTHER_SECTOR_VALUE}>Otro sector (escribir manualmente)</option>
          </select>
        </div>
      </div>

      {sectorChoice === OTHER_SECTOR_VALUE && (
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Nombre del sector *
          </label>
          <input
            type="text"
            required
            value={customSector}
            onChange={(e) => setCustomSector(e.target.value)}
            placeholder="Escribe el nombre del barrio, caserío o urbanización"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>
      )}

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Dirección exacta <span className="text-slate-400 font-normal">(opcional · punto de referencia)</span>
        </label>
        <input
          type="text"
          value={direccionExacta}
          onChange={(e) => setDireccionExacta(e.target.value)}
          placeholder="Ej: Calle 4, Casa #12, frente a la farmacia / diagonal a la plaza"
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
        />
      </div>

      <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-200/80">
        Se guardará como: <span className="text-slate-700 font-medium">{fullAddress}</span>
      </p>
    </div>
  );
}
