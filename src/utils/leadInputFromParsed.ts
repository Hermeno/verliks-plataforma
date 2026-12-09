import {
  FrequencyType,
  LeadInputState,
  ParsedLeadPayload,
  PricingConfig,
  ServiceType,
} from '../types/pricing';
import { formatOfficialCityName, inferConnecticutCityFromZip } from './cityFormatter';
import { mapRoomsToTierId } from './pricingEngine';

/**
 * Converte o que o leitor de lead achou (nome, ZIP, quartos, frequência...) nos
 * campos da calculadora. Usado pelo "colar mensagem do lead" e pelo lead que chega
 * pelo formulário no Messenger, para os dois darem exatamente o mesmo orçamento.
 */
export function applyParsedPayloadToInput(
  prev: LeadInputState,
  payload: Partial<ParsedLeadPayload>,
  config: PricingConfig
): { input: LeadInputState; missing: Set<string> } {
  const zipCode = (payload.zip_code ?? '').trim();
  // Link (ex.: página do Facebook) não é cidade: descarta e tenta pelo ZIP.
  const rawCity = formatOfficialCityName(payload.cidade ?? '');
  const deducedCity = rawCity || inferConnecticutCityFromZip(zipCode);
  const formattedCity = deducedCity ? formatOfficialCityName(deducedCity) : '';

  const quartos =
    typeof payload.quartos === 'number' && Number.isFinite(payload.quartos) ? payload.quartos : null;
  const banheiros =
    typeof payload.banheiros === 'number' && Number.isFinite(payload.banheiros) ? payload.banheiros : null;
  const mappedTierId = mapRoomsToTierId(quartos, banheiros, config.tiers);

  const rawFreq = payload.frequencia && payload.frequencia !== 'nao_informado' ? payload.frequencia : '';
  const rawTipo = payload.tipo && payload.tipo !== 'nao_informado' ? payload.tipo : '';

  let nextServiceType: ServiceType = prev.serviceType;
  let serviceIdentified = false;
  if (rawTipo === 'recorrente' || rawTipo === 'deep_clean' || rawTipo === 'move_in_out' || rawTipo === 'visita_avulsa') {
    nextServiceType = rawTipo;
    serviceIdentified = true;
  } else if (rawFreq === 'semanal' || rawFreq === 'quinzenal' || rawFreq === 'mensal') {
    nextServiceType = 'recorrente';
    serviceIdentified = true;
  } else if (rawFreq === 'unica') {
    nextServiceType = 'primeira_avulsa';
    serviceIdentified = true;
  }

  let nextFrequency: FrequencyType = prev.frequency;
  let frequencyIdentified = false;
  if (rawFreq === 'semanal' || rawFreq === 'quinzenal' || rawFreq === 'mensal') {
    nextFrequency = rawFreq;
    frequencyIdentified = true;
  }

  const promoActive = Boolean(payload.promocao);
  const promoPct =
    promoActive && typeof payload.promocao_percentual === 'number' && payload.promocao_percentual > 0
      ? String(payload.promocao_percentual)
      : '';
  const promoLabel = promoActive ? (payload.promocao_nome ?? '').trim() : '';

  const nome = (payload.nome ?? '').trim();
  const telefone = (payload.telefone ?? '').trim();
  const email = (payload.email ?? '').trim();
  const dataDesejada = (payload.data_desejada ?? '').trim();
  const melhorContato = (payload.melhor_contato ?? '').trim();
  const observacoes = (payload.observacoes ?? '').trim();

  const missing = new Set<string>();
  if (!nome) missing.add('clientName');
  if (!telefone) missing.add('phone');
  if (!email) missing.add('email');
  if (!zipCode) missing.add('zipCode');
  if (!formattedCity) missing.add('city');
  if (!dataDesejada) missing.add('desiredDate');
  if (!melhorContato) missing.add('bestContact');
  if (!mappedTierId) missing.add('selectedTierId');
  if (!serviceIdentified) missing.add('serviceType');
  if (nextServiceType === 'recorrente' && !frequencyIdentified) missing.add('frequency');

  return {
    input: {
      ...prev,
      clientName: nome,
      phone: telefone,
      email,
      zipCode,
      city: formattedCity,
      desiredDate: dataDesejada,
      bestContact: melhorContato,
      notes: observacoes,
      selectedTierId: mappedTierId ?? prev.selectedTierId,
      serviceType: nextServiceType,
      frequency: nextFrequency,
      promoPercent: promoPct,
      promoName: promoLabel,
    },
    missing,
  };
}
