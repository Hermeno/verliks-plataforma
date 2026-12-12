// GERADO por scripts/build-first-quote.mjs. NÃO EDITAR À MÃO.
// @ts-nocheck

// src/data/defaultPricing.ts
var LEAD_ORIGIN_OPTIONS = [
  "Facebook",
  "Site",
  "Liga\xE7\xE3o",
  "Thumbtack",
  "Nextdoor",
  "Indica\xE7\xE3o",
  "Grupo do Facebook",
  "WhatsApp",
  "SMS",
  "Outro"
];
var DEFAULT_CITY_FIXED_DAYS = [
  { city: "Norwalk", weekday: "Thursday" },
  { city: "Stamford", weekday: "Thursday" }
];
var DEFAULT_COMPANY_FACTS = [
  "Servi\xE7os: limpeza residencial recorrente (weekly, every other week, monthly), primeira limpeza, deep cleaning, move-in/move-out (casa vazia), Airbnb entre h\xF3spedes, escrit\xF3rio e pequena loja, p\xF3s-obra, organiza\xE7\xE3o (sob or\xE7amento). Extras: forno, geladeira e arm\xE1rios por dentro, janelas por dentro, roupa de cama. N\xC3O fazemos limpeza industrial.",
  "A limpeza regular inclui: tirar p\xF3, aspirar e passar pano no ch\xE3o, banheiros (vaso, pia, box, espelho), cozinha (bancada, pia, fog\xE3o por cima, eletrodom\xE9sticos por fora), micro-ondas por dentro, arrumar camas e tirar o lixo.",
  "Pol\xEDticas: pagamento no dia, depois da limpeza, por Zelle, Venmo ou dinheiro. Cancelamento ou reagendamento sem custo com 3 dias de anteced\xEAncia; cancelamento com menos de 3 dias tem taxa de $60. Levamos produtos e equipamentos. Pets sem problema (n\xE3o recolhemos fezes). Aceitamos chave ou c\xF3digo da porta. Avisamos ao chegar e ao terminar. Mais de 2.000 limpezas em Connecticut."
].join("\n");
var DEFAULT_PRICING_CONFIG = {
  tiers: [
    {
      id: "1q_1b",
      label: "1 quarto, 1 banheiro",
      refSqFt: 700,
      semanal: 100,
      quinzenal: 110,
      mensal: 150,
      primeiraLimpeza: 150,
      deepClean: 240
    },
    {
      id: "1q_2b",
      label: "1 quarto, 2 banheiros",
      refSqFt: 800,
      semanal: 110,
      quinzenal: 115,
      mensal: 135,
      primeiraLimpeza: 160,
      deepClean: 260
    },
    {
      id: "2q_1b",
      label: "2 quartos, 1 banheiro",
      refSqFt: 900,
      semanal: 110,
      quinzenal: 120,
      mensal: 135,
      primeiraLimpeza: 170,
      deepClean: 280
    },
    {
      id: "2q_2b",
      label: "2 quartos, 2 banheiros",
      refSqFt: 1100,
      semanal: 120,
      quinzenal: 130,
      mensal: 150,
      primeiraLimpeza: 190,
      deepClean: 320
    },
    {
      id: "3q_2b",
      label: "3 quartos, 2 banheiros",
      refSqFt: 1400,
      semanal: 135,
      quinzenal: 150,
      mensal: 175,
      primeiraLimpeza: 230,
      deepClean: 390
    },
    {
      id: "3q_3b",
      label: "3 quartos, 3 banheiros",
      refSqFt: 1700,
      semanal: 150,
      quinzenal: 165,
      mensal: 195,
      primeiraLimpeza: 260,
      deepClean: 440
    },
    {
      id: "4q_2_3b",
      label: "4 quartos, 2-3 banheiros",
      refSqFt: 2e3,
      semanal: 165,
      quinzenal: 180,
      mensal: 210,
      primeiraLimpeza: 290,
      deepClean: 490
    },
    {
      id: "5q_3pb",
      label: "5 quartos, 3+ banheiros",
      refSqFt: 2600,
      semanal: 200,
      quinzenal: 220,
      mensal: 255,
      primeiraLimpeza: 360,
      deepClean: 700
    }
  ],
  moveInOutPercent: 10,
  conditionModeratePercent: 10,
  conditionHeavyPercent: 25,
  petOnePrice: 10,
  petTwoPlusPrice: 20,
  deepCleanRangeMarginPercent: 20,
  defaultDayOption1: "Tuesday",
  defaultDayOption2: "Thursday",
  cityFixedDays: DEFAULT_CITY_FIXED_DAYS,
  serviceBaseLocation: "Stamford, CT 06901",
  serviceMaxRadiusMiles: 35,
  servedCities: ["Stamford", "Norwalk"],
  teamWhatsAppNumbers: [],
  googleReviewLink: "",
  homeStartAddress: "",
  companyFacts: DEFAULT_COMPANY_FACTS,
  extras: {
    forno: 35,
    geladeira: 35,
    janelaPorUnidade: 15,
    armarios: 40,
    roupaDeCama: 10
  },
  visitaAvulsa: {
    fogaoEForno: 90,
    geladeira: 90,
    fornoEGeladeira: 125,
    soJanelasMinimo: 90
  },
  negotiation: {
    competitiveDiscountPercent: 10,
    minimumFloorPercent: 20,
    twoHourPackagePrice: 140,
    defaultHibernateDate: "2027-03-20",
    seasonalPromo: {
      active: false,
      name: "Spring Refresh",
      percent: 15,
      expiresAt: ""
    }
  }
};
var INITIAL_LEAD_STATE = {
  clientName: "",
  phone: "",
  email: "",
  streetAddress: "",
  zipCode: "",
  city: "",
  desiredDate: "",
  bestContact: "",
  origin: "",
  adCode: "",
  squareFeet: "",
  notes: "",
  selectedTierId: "2q_2b",
  serviceType: "recorrente",
  frequency: "quinzenal",
  houseCondition: "padrao",
  petsOption: "nenhum",
  visitaAvulsaOption: "fogao_forno",
  extras: {
    forno: false,
    geladeira: false,
    janelas: false,
    windowCount: 6,
    armarios: false,
    roupaDeCama: false,
    bedCount: 1
  },
  promoPercent: "",
  promoName: "",
  dayOption1: "Tuesday",
  dayOption2: "Thursday"
};
var FREQUENCY_LABELS = {
  semanal: "Semanal",
  quinzenal: "Quinzenal",
  mensal: "Mensal"
};
var VISITA_AVULSA_LABELS = {
  fogao_forno: "S\xF3 fog\xE3o e forno",
  geladeira: "S\xF3 geladeira",
  forno_geladeira: "Forno e geladeira juntos",
  so_janelas: "S\xF3 janelas"
};
var NEGOTIATION_STAGES = [
  "Novo",
  "Aguardando fotos",
  "Or\xE7amento enviado",
  "Obje\xE7\xE3o",
  "Sem resposta",
  "Agendado",
  "Cliente fixo",
  "Perdido",
  "Hibernar"
];
var OBJECTION_OPTIONS = [
  {
    id: "caro",
    label: "Est\xE1 caro",
    strategyHint: "N\xE3o baixe pre\xE7o de cara; mostre o que est\xE1 incluso, que s\xF3 paga depois da limpeza e ofere\xE7a um extra de valor."
  },
  {
    id: "marido_esposa",
    label: "Vou falar com meu marido/esposa",
    strategyHint: "Ofere\xE7a visita r\xE1pida sem compromisso com os dois ou resumo curto para ela mostrar."
  },
  {
    id: "comparando_precos",
    label: "Estou comparando pre\xE7os",
    strategyHint: "Mostre cuidado nos detalhes e lembre que ela s\xF3 paga depois de ver a casa limpa."
  },
  {
    id: "eu_te_aviso",
    label: "Eu te aviso",
    strategyHint: "Agrade\xE7a e agende automaticamente o follow-up do Dia 2 (bloqueado por 2 dias)."
  },
  {
    id: "tem_avaliacoes",
    label: "Tem avalia\xE7\xF5es?",
    strategyHint: "Responda que pode enviar prints reais de clientes e reforce que s\xF3 paga depois de ver limpo."
  },
  {
    id: "quanto_por_hora",
    label: "Quanto por hora?",
    strategyHint: "Ofere\xE7a o Pacote 2 Horas (pre\xE7o fixo em Ajustes), onde a cliente escolhe o que limpar."
  },
  {
    id: "ja_tenho_alguem",
    label: "J\xE1 tenho algu\xE9m",
    strategyHint: "Ofere\xE7a-se como op\xE7\xE3o reserva quando a faxineira atual faltar ou viajar."
  },
  {
    id: "procurando_emprego",
    label: "Estou procurando emprego",
    strategyHint: 'Responda com educa\xE7\xE3o e salve o contato na lista "Poss\xEDveis ajudantes".'
  },
  {
    id: "fora_da_area",
    label: "Fora da minha \xE1rea",
    strategyHint: "Encerre o atendimento com educa\xE7\xE3o."
  }
];

// src/utils/cityFormatter.ts
var OFFICIAL_CITY_MAP = {
  // South & Central Florida
  "boca raton": "Boca Raton",
  bocaraton: "Boca Raton",
  "deerfield": "Deerfield Beach",
  "deerfild": "Deerfield Beach",
  "deerfield beach": "Deerfield Beach",
  pompano: "Pompano Beach",
  "pompano beach": "Pompano Beach",
  delray: "Delray Beach",
  "delray beach": "Delray Beach",
  boynton: "Boynton Beach",
  "boynton beach": "Boynton Beach",
  "west palm": "West Palm Beach",
  "west palm beach": "West Palm Beach",
  "palm beach": "Palm Beach",
  "palm beach gardens": "Palm Beach Gardens",
  "royal palm": "Royal Palm Beach",
  "royal palm beach": "Royal Palm Beach",
  "lake worth": "Lake Worth Beach",
  "lake worth beach": "Lake Worth Beach",
  wellington: "Wellington",
  greenacres: "Greenacres",
  jupiter: "Jupiter",
  stuart: "Stuart",
  "port st lucie": "Port St. Lucie",
  "port st. lucie": "Port St. Lucie",
  "port saint lucie": "Port St. Lucie",
  "vero beach": "Vero Beach",
  "fort lauderdale": "Fort Lauderdale",
  "ft lauderdale": "Fort Lauderdale",
  "ft. lauderdale": "Fort Lauderdale",
  "fort laudedale": "Fort Lauderdale",
  "lauderdale by the sea": "Lauderdale-by-the-Sea",
  "lauderdale-by-the-sea": "Lauderdale-by-the-Sea",
  "lighthouse point": "Lighthouse Point",
  "coral springs": "Coral Springs",
  "coconut creek": "Coconut Creek",
  parkland: "Parkland",
  margate: "Margate",
  tamarac: "Tamarac",
  sunrise: "Sunrise",
  plantation: "Plantation",
  davie: "Davie",
  weston: "Weston",
  hollywood: "Hollywood",
  hallandale: "Hallandale Beach",
  "hallandale beach": "Hallandale Beach",
  "pembroke pines": "Pembroke Pines",
  miramar: "Miramar",
  aventura: "Aventura",
  "sunny isles": "Sunny Isles Beach",
  "sunny isles beach": "Sunny Isles Beach",
  "north miami": "North Miami",
  "north miami beach": "North Miami Beach",
  miami: "Miami",
  "miami beach": "Miami Beach",
  "coral gables": "Coral Gables",
  doral: "Doral",
  kendall: "Kendall",
  homestead: "Homestead",
  orlando: "Orlando",
  kissimmee: "Kissimmee",
  "winter park": "Winter Park",
  "winter garden": "Winter Garden",
  clermont: "Clermont",
  "lake buena vista": "Lake Buena Vista",
  celebration: "Celebration",
  tampa: "Tampa",
  clearwater: "Clearwater",
  "st petersburg": "St. Petersburg",
  "st. petersburg": "St. Petersburg",
  "saint petersburg": "St. Petersburg",
  sarasota: "Sarasota",
  naples: "Naples",
  "fort myers": "Fort Myers",
  "ft myers": "Fort Myers",
  "ft. myers": "Fort Myers",
  "cape coral": "Cape Coral",
  jacksonville: "Jacksonville",
  "st augustine": "St. Augustine",
  "st. augustine": "St. Augustine",
  "saint augustine": "St. Augustine",
  "st cloud": "St. Cloud",
  "st. cloud": "St. Cloud",
  "saint cloud": "St. Cloud",
  // Massachusetts / New England / Tri-State / Major US Cities
  boston: "Boston",
  framingham: "Framingham",
  marlborough: "Marlborough",
  worcester: "Worcester",
  somerville: "Somerville",
  cambridge: "Cambridge",
  everett: "Everett",
  malden: "Malden",
  medford: "Medford",
  woburn: "Woburn",
  lowell: "Lowell",
  quincy: "Quincy",
  brockton: "Brockton",
  plymouth: "Plymouth",
  hyannis: "Hyannis",
  danbury: "Danbury",
  bridgeport: "Bridgeport",
  stamford: "Stamford",
  norwalk: "Norwalk",
  greenwich: "Greenwich",
  westport: "Westport",
  fairfield: "Fairfield",
  darien: "Darien",
  "new canaan": "New Canaan",
  ridgefield: "Ridgefield",
  wilton: "Wilton",
  trumbull: "Trumbull",
  shelton: "Shelton",
  milford: "Milford",
  stratford: "Stratford",
  "new haven": "New Haven",
  hartford: "Hartford",
  "west hartford": "West Hartford",
  "new britain": "New Britain",
  waterbury: "Waterbury",
  meriden: "Meriden",
  middletown: "Middletown",
  bristol: "Bristol",
  manchester: "Manchester",
  glastonbury: "Glastonbury",
  southington: "Southington",
  cheshire: "Cheshire",
  wallingford: "Wallingford",
  hamden: "Hamden",
  branford: "Branford",
  guilford: "Guilford",
  madison: "Madison",
  bethel: "Bethel",
  brookfield: "Brookfield",
  newtown: "Newtown",
  monroe: "Monroe",
  easton: "Easton",
  redding: "Redding",
  southport: "Southport",
  "old greenwich": "Old Greenwich",
  "cos cob": "Cos Cob",
  riverside: "Riverside",
  torrington: "Torrington",
  groton: "Groton",
  "new london": "New London",
  mystic: "Mystic",
  norwich: "Norwich",
  enfield: "Enfield",
  vernon: "Vernon",
  farmington: "Farmington",
  avon: "Avon",
  simsbury: "Simsbury",
  orange: "Orange",
  woodbridge: "Woodbridge",
  "new york": "New York",
  "nova york": "New York",
  "nova iorque": "New York",
  "jersey city": "Jersey City",
  newark: "Newark",
  elizabeth: "Elizabeth",
  philadelphia: "Philadelphia",
  filadelfia: "Philadelphia",
  atlanta: "Atlanta",
  marietta: "Marietta",
  alpharetta: "Alpharetta",
  charlotte: "Charlotte",
  raleigh: "Raleigh",
  austin: "Austin",
  dallas: "Dallas",
  houston: "Houston",
  chicago: "Chicago",
  "las vegas": "Las Vegas",
  "los angeles": "Los Angeles",
  "san diego": "San Diego",
  "sao diego": "San Diego",
  "san francisco": "San Francisco",
  "sao francisco": "San Francisco",
  seattle: "Seattle"
};
var LOWERCASE_PARTICLES = /* @__PURE__ */ new Set(["of", "the", "and", "by", "in", "on", "at"]);
function stripDiacritics(str) {
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
var URL_TOKEN = /(?:https?:\/\/|www\.)\S*|\S+@\S+\.\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|co|us|me|info|biz|app|link|ly)\b(?:\/\S*)?/gi;
function stripUrlsFromCity(raw) {
  return (raw || "").replace(URL_TOKEN, " ").replace(/[|]+/g, " ").replace(/\s+/g, " ").replace(/^[\s,;:\-–]+|[\s,;:\-–]+$/g, "").trim();
}
function formatOfficialCityName(raw) {
  const collapsed = stripUrlsFromCity(raw);
  if (!collapsed) return "";
  const lookupKey = stripDiacritics(collapsed).toLowerCase();
  if (OFFICIAL_CITY_MAP[lookupKey]) {
    return OFFICIAL_CITY_MAP[lookupKey];
  }
  const words = collapsed.split(" ");
  return words.map((word, index) => {
    const clean = stripDiacritics(word).toLowerCase();
    if (clean === "st" || clean === "st.") return "St.";
    if (clean === "ft" || clean === "ft.") return "Ft.";
    if (clean === "mt" || clean === "mt.") return "Mt.";
    if (index > 0 && LOWERCASE_PARTICLES.has(clean)) {
      return clean;
    }
    if (clean.includes("-")) {
      return clean.split("-").map(
        (part, pIdx) => pIdx > 0 && LOWERCASE_PARTICLES.has(part) ? part : part.charAt(0).toUpperCase() + part.slice(1)
      ).join("-");
    }
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }).join(" ");
}
var CT_ZIP_CITY_MAP = {
  // Fairfield County
  "06901": "Stamford",
  "06902": "Stamford",
  "06903": "Stamford",
  "06904": "Stamford",
  "06905": "Stamford",
  "06906": "Stamford",
  "06907": "Stamford",
  "06910": "Stamford",
  "06911": "Stamford",
  "06912": "Stamford",
  "06913": "Stamford",
  "06914": "Stamford",
  "06830": "Greenwich",
  "06831": "Greenwich",
  "06836": "Greenwich",
  "06807": "Cos Cob",
  "06870": "Old Greenwich",
  "06878": "Riverside",
  "06820": "Darien",
  "06840": "New Canaan",
  "06850": "Norwalk",
  "06851": "Norwalk",
  "06852": "Norwalk",
  "06853": "Norwalk",
  "06854": "Norwalk",
  "06855": "Norwalk",
  "06856": "Norwalk",
  "06857": "Norwalk",
  "06858": "Norwalk",
  "06860": "Norwalk",
  "06880": "Westport",
  "06881": "Westport",
  "06838": "Greens Farms",
  "06883": "Weston",
  "06897": "Wilton",
  "06877": "Ridgefield",
  "06879": "Ridgefield",
  "06824": "Fairfield",
  "06825": "Fairfield",
  "06828": "Fairfield",
  "06890": "Southport",
  "06810": "Danbury",
  "06811": "Danbury",
  "06813": "Danbury",
  "06814": "Danbury",
  "06812": "New Fairfield",
  "06801": "Bethel",
  "06804": "Brookfield",
  "06784": "Sherman",
  "06470": "Newtown",
  "06482": "Sandy Hook",
  "06468": "Monroe",
  "06612": "Easton",
  "06896": "Redding",
  "06875": "Redding Center",
  "06876": "Redding Ridge",
  "06611": "Trumbull",
  "06484": "Shelton",
  "06614": "Stratford",
  "06615": "Stratford",
  "06601": "Bridgeport",
  "06604": "Bridgeport",
  "06605": "Bridgeport",
  "06606": "Bridgeport",
  "06607": "Bridgeport",
  "06608": "Bridgeport",
  "06610": "Bridgeport",
  // New Haven County
  "06460": "Milford",
  "06461": "Milford",
  "06477": "Orange",
  "06516": "West Haven",
  "06510": "New Haven",
  "06511": "New Haven",
  "06512": "New Haven",
  "06513": "New Haven",
  "06515": "New Haven",
  "06519": "New Haven",
  "06520": "New Haven",
  "06514": "Hamden",
  "06517": "Hamden",
  "06518": "Hamden",
  "06473": "North Haven",
  "06525": "Woodbridge",
  "06524": "Bethany",
  "06405": "Branford",
  "06437": "Guilford",
  "06443": "Madison",
  "06492": "Wallingford",
  "06410": "Cheshire",
  "06450": "Meriden",
  "06451": "Meriden",
  "06488": "Southbury",
  "06478": "Oxford",
  "06483": "Seymour",
  "06401": "Ansonia",
  "06418": "Derby",
  "06770": "Naugatuck",
  "06702": "Waterbury",
  "06704": "Waterbury",
  "06705": "Waterbury",
  "06706": "Waterbury",
  "06708": "Waterbury",
  "06710": "Waterbury",
  "06762": "Middlebury",
  "06716": "Wolcott",
  "06712": "Prospect",
  // Hartford, Middlesex, Litchfield, Tolland, New London
  "06103": "Hartford",
  "06105": "Hartford",
  "06106": "Hartford",
  "06112": "Hartford",
  "06114": "Hartford",
  "06120": "Hartford",
  "06107": "West Hartford",
  "06110": "West Hartford",
  "06117": "West Hartford",
  "06119": "West Hartford",
  "06108": "East Hartford",
  "06118": "East Hartford",
  "06109": "Wethersfield",
  "06111": "Newington",
  "06002": "Bloomfield",
  "06095": "Windsor",
  "06074": "South Windsor",
  "06040": "Manchester",
  "06042": "Manchester",
  "06033": "Glastonbury",
  "06032": "Farmington",
  "06085": "Unionville",
  "06001": "Avon",
  "06070": "Simsbury",
  "06019": "Canton",
  "06035": "Granby",
  "06051": "New Britain",
  "06052": "New Britain",
  "06053": "New Britain",
  "06037": "Berlin",
  "06062": "Plainville",
  "06010": "Bristol",
  "06489": "Southington",
  "06082": "Enfield",
  "06067": "Rocky Hill",
  "06416": "Cromwell",
  "06457": "Middletown",
  "06480": "Portland",
  "06066": "Vernon",
  "06084": "Tolland",
  "06029": "Ellington",
  "06790": "Torrington",
  "06776": "New Milford",
  "06759": "Litchfield",
  "06793": "Washington",
  "06320": "New London",
  "06340": "Groton",
  "06355": "Mystic",
  "06378": "Stonington",
  "06385": "Waterford",
  "06360": "Norwich",
  "06371": "Old Lyme",
  "06475": "Old Saybrook",
  "06426": "Essex",
  "06413": "Clinton",
  "06498": "Westbrook"
};
function inferConnecticutCityFromZip(zipRaw) {
  const digits = zipRaw.replace(/\D/g, "").slice(0, 5);
  if (digits.length < 5) return "";
  return CT_ZIP_CITY_MAP[digits] ?? "";
}

// src/utils/dateOptions.ts
var WEEKDAY_CHOICES = [
  { value: "Monday", labelPt: "Segunda-feira", shortPt: "segunda", dayIndex: 1 },
  { value: "Tuesday", labelPt: "Ter\xE7a-feira", shortPt: "ter\xE7a", dayIndex: 2 },
  { value: "Wednesday", labelPt: "Quarta-feira", shortPt: "quarta", dayIndex: 3 },
  { value: "Thursday", labelPt: "Quinta-feira", shortPt: "quinta", dayIndex: 4 },
  { value: "Friday", labelPt: "Sexta-feira", shortPt: "sexta", dayIndex: 5 },
  { value: "Saturday", labelPt: "S\xE1bado", shortPt: "s\xE1bado", dayIndex: 6 },
  { value: "Sunday", labelPt: "Domingo", shortPt: "domingo", dayIndex: 0 }
];
var EN_WEEKDAYS = {
  0: "Sunday",
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday"
};
var EN_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
var PT_SHORT_WEEKDAYS = {
  0: "domingo",
  1: "segunda",
  2: "ter\xE7a",
  3: "quarta",
  4: "quinta",
  5: "sexta",
  6: "s\xE1bado"
};
function stripAccents(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
function normalizeWeekdayName(raw, fallback = "Tuesday") {
  const cleaned = stripAccents(raw || "");
  if (!cleaned) return fallback;
  if (cleaned.startsWith("mon") || cleaned.startsWith("segunda")) return "Monday";
  if (cleaned.startsWith("tue") || cleaned.startsWith("terca")) return "Tuesday";
  if (cleaned.startsWith("wed") || cleaned.startsWith("quarta")) return "Wednesday";
  if (cleaned.startsWith("thu") || cleaned.startsWith("quinta")) return "Thursday";
  if (cleaned.startsWith("fri") || cleaned.startsWith("sexta")) return "Friday";
  if (cleaned.startsWith("sat") || cleaned.startsWith("sabado")) return "Saturday";
  if (cleaned.startsWith("sun") || cleaned.startsWith("domingo")) return "Sunday";
  return fallback;
}
function getWeekdayChoice(raw, fallback = "Tuesday") {
  const normalized = normalizeWeekdayName(raw, fallback);
  return WEEKDAY_CHOICES.find((item) => item.value === normalized) ?? WEEKDAY_CHOICES[1];
}
function isUsHoliday(date) {
  const month = date.getMonth();
  const day = date.getDate();
  const dow = date.getDay();
  if (month === 0 && day === 1) return true;
  if (month === 4 && dow === 1 && day >= 25) return true;
  if (month === 6 && day === 4) return true;
  if (month === 8 && dow === 1 && day <= 7) return true;
  if (month === 10 && dow === 4 && day >= 22 && day <= 28) return true;
  if (month === 11 && day === 25) return true;
  return false;
}
function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function formatDateOptionEn(date) {
  const weekday = EN_WEEKDAYS[date.getDay()];
  const month = EN_MONTHS_SHORT[date.getMonth()];
  const day = date.getDate();
  return `${weekday}, ${month} ${day}`;
}
function formatDateOptionPt(date) {
  const weekday = PT_SHORT_WEEKDAYS[date.getDay()];
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${weekday}, ${day}/${month}`;
}
function getNextAvailableWeekdayDate(weekdayRaw, fromDate = /* @__PURE__ */ new Date(), fallback = "Tuesday", minOffsetDays = 1) {
  const choice = getWeekdayChoice(weekdayRaw, fallback);
  const startBase = new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate()
  );
  const safeMinOffset = Math.max(1, Math.floor(minOffsetDays));
  for (let offset = safeMinOffset; offset <= 90; offset += 1) {
    const candidate = new Date(
      startBase.getFullYear(),
      startBase.getMonth(),
      startBase.getDate() + offset
    );
    if (candidate.getDay() === choice.dayIndex && !isUsHoliday(candidate)) {
      return {
        weekday: choice.value,
        date: candidate,
        dateKey: toDateKey(candidate),
        en: formatDateOptionEn(candidate),
        pt: formatDateOptionPt(candidate)
      };
    }
  }
  const fallbackDate = new Date(
    startBase.getFullYear(),
    startBase.getMonth(),
    startBase.getDate() + safeMinOffset
  );
  return {
    weekday: EN_WEEKDAYS[fallbackDate.getDay()],
    date: fallbackDate,
    dateKey: toDateKey(fallbackDate),
    en: formatDateOptionEn(fallbackDate),
    pt: formatDateOptionPt(fallbackDate)
  };
}
function getTwoSuggestedDateOptions(day1Raw, day2Raw, fromDate = /* @__PURE__ */ new Date()) {
  const first = getNextAvailableWeekdayDate(day1Raw, fromDate, "Tuesday", 1);
  let second = getNextAvailableWeekdayDate(day2Raw, fromDate, "Thursday", 1);
  if (first.dateKey === second.dateKey) {
    second = getNextAvailableWeekdayDate(day2Raw, first.date, "Thursday", 1);
  }
  const ordered = [first, second].sort(
    (a, b) => a.dateKey.localeCompare(b.dateKey)
  );
  return [ordered[0], ordered[1]];
}
function normalizeCityLookupKey(raw) {
  return stripAccents((raw || "").split(",")[0] || "");
}
function resolveDateOptionsForCity(city, cityFixedDays = [], defaultDay1 = "Tuesday", defaultDay2 = "Thursday", referenceDate = /* @__PURE__ */ new Date()) {
  const cityKey = normalizeCityLookupKey(city || "");
  const matchedRule = cityKey ? cityFixedDays.find(
    (rule) => normalizeCityLookupKey(rule.city) === cityKey
  ) : void 0;
  if (matchedRule) {
    const fixedChoice = getWeekdayChoice(matchedRule.weekday, "Thursday");
    const dates2 = getTwoSuggestedDateOptions(
      fixedChoice.value,
      fixedChoice.value,
      referenceDate
    );
    return {
      isFixedCityDay: true,
      fixedWeekday: fixedChoice.value,
      fixedWeekdayPt: fixedChoice.labelPt,
      dates: dates2,
      proofWeekdayEn: fixedChoice.value
    };
  }
  const dates = getTwoSuggestedDateOptions(defaultDay1, defaultDay2, referenceDate);
  return {
    isFixedCityDay: false,
    fixedWeekday: null,
    fixedWeekdayPt: null,
    dates,
    proofWeekdayEn: normalizeWeekdayName(defaultDay1, "Tuesday")
  };
}

// src/utils/pricingEngine.ts
function roundToNearest5(value) {
  return Math.round(value / 5) * 5;
}
function getConditionMultiplier(condition, config) {
  if (condition === "moderado") {
    const pct = config?.conditionModeratePercent ?? 10;
    return Math.max(0, pct) / 100;
  }
  if (condition === "pesado") {
    const pct = config?.conditionHeavyPercent ?? 25;
    return Math.max(0, pct) / 100;
  }
  return 0;
}
function getPetsAddon(pets, config) {
  if (pets === "um") return Math.max(0, config?.petOnePrice ?? 10);
  if (pets === "dois_ou_mais") return Math.max(0, config?.petTwoPlusPrice ?? 20);
  return 0;
}
function computeDeepCleanRangeMax(basePrice, marginPercent) {
  const safeMargin = Math.max(0, Number(marginPercent) || 0);
  return roundToNearest5(Math.max(0, basePrice) * (1 + safeMargin / 100));
}
function resolveEffectiveTier(tiers, selectedTierId, squareFeetRaw) {
  const selectedIndex = Math.max(
    0,
    tiers.findIndex((t) => t.id === selectedTierId)
  );
  const selectedTier = tiers[selectedIndex] ?? tiers[0];
  const sqFtThreshold = Math.round(selectedTier.refSqFt * 1.3);
  const trimmed = squareFeetRaw.trim();
  const parsed = trimmed ? Number(trimmed) : NaN;
  const parsedSqFt = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  if (parsedSqFt !== null && parsedSqFt > sqFtThreshold) {
    const nextIndex = Math.min(selectedIndex + 1, tiers.length - 1);
    const effectiveTier = tiers[nextIndex];
    return {
      selectedTier,
      effectiveTier,
      tierUpgradedBySqFt: nextIndex > selectedIndex,
      sqFtThreshold,
      parsedSqFt
    };
  }
  return {
    selectedTier,
    effectiveTier: selectedTier,
    tierUpgradedBySqFt: false,
    sqFtThreshold,
    parsedSqFt
  };
}
function mapRoomsToTierId(quartos, banheiros, tiers) {
  if (quartos === null && banheiros === null) return null;
  const q = quartos ?? (banheiros !== null && banheiros >= 3 ? 3 : 2);
  const b = banheiros ?? (q >= 3 ? 2 : 1);
  let targetId = "2q_2b";
  if (q >= 5) {
    targetId = "5q_3pb";
  } else if (q === 4) {
    targetId = "4q_2_3b";
  } else if (q === 3) {
    targetId = b >= 3 ? "3q_3b" : "3q_2b";
  } else if (q === 2) {
    targetId = b >= 2 ? "2q_2b" : "2q_1b";
  } else {
    targetId = b >= 2 ? "1q_2b" : "1q_1b";
  }
  return tiers.some((t) => t.id === targetId) ? targetId : tiers[0]?.id ?? null;
}
function parsePromoPercent(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(100, Math.round(num * 100) / 100);
}
function computePromoValues(tablePrice, promoPercent) {
  if (promoPercent <= 0) {
    return {
      primaryPromoPrice: null,
      primaryDiscountAmount: 0,
      effectiveDefaultPrimaryPrice: tablePrice
    };
  }
  const discounted = Math.max(
    0,
    Math.round(tablePrice * (1 - promoPercent / 100))
  );
  return {
    primaryPromoPrice: discounted,
    primaryDiscountAmount: Math.max(0, tablePrice - discounted),
    effectiveDefaultPrimaryPrice: discounted
  };
}
function calculateQuote(input, config) {
  const {
    selectedTier,
    effectiveTier,
    tierUpgradedBySqFt,
    sqFtThreshold,
    parsedSqFt
  } = resolveEffectiveTier(
    config.tiers,
    input.selectedTierId,
    input.squareFeet
  );
  if (input.serviceType === "visita_avulsa") {
    const breakdown = [];
    let rawTotal = 0;
    if (input.visitaAvulsaOption === "fogao_forno") {
      rawTotal = config.visitaAvulsa.fogaoEForno;
      breakdown.push({
        label: VISITA_AVULSA_LABELS.fogao_forno,
        amount: rawTotal
      });
    } else if (input.visitaAvulsaOption === "geladeira") {
      rawTotal = config.visitaAvulsa.geladeira;
      breakdown.push({
        label: VISITA_AVULSA_LABELS.geladeira,
        amount: rawTotal
      });
    } else if (input.visitaAvulsaOption === "forno_geladeira") {
      rawTotal = config.visitaAvulsa.fornoEGeladeira;
      breakdown.push({
        label: VISITA_AVULSA_LABELS.forno_geladeira,
        amount: rawTotal
      });
    } else {
      const qty = Math.max(1, Math.round(input.extras.windowCount || 1));
      const calcWindows = qty * config.extras.janelaPorUnidade;
      const minWindows = config.visitaAvulsa.soJanelasMinimo;
      rawTotal = Math.max(minWindows, calcWindows);
      breakdown.push({
        label: `S\xF3 janelas (${qty} \xD7 $${config.extras.janelaPorUnidade})`,
        amount: calcWindows,
        note: calcWindows < minWindows ? `Aplicado m\xEDnimo avulso de $${minWindows}` : void 0
      });
    }
    const promoPercent2 = parsePromoPercent(input.promoPercent);
    const roundedTotal = roundToNearest5(rawTotal);
    const promoVals2 = computePromoValues(roundedTotal, promoPercent2);
    return {
      isRecurring: false,
      isVisitaAvulsa: true,
      isDeepCleanScope: false,
      selectedTier,
      effectiveTier,
      tierUpgradedBySqFt: false,
      sqFtThreshold,
      parsedSqFt,
      primaryTablePrice: roundedTotal,
      promoPercent: promoPercent2,
      ...promoVals2,
      deepCleanRangeMax: null,
      primaryLabel: `Visita avulsa \xB7 ${VISITA_AVULSA_LABELS[input.visitaAvulsaOption]}`,
      primaryBreakdown: breakdown,
      recurringTablePrice: null,
      biweeklyTablePrice: null,
      recurringLabel: null,
      recurringBreakdown: []
    };
  }
  const isMoveInOut = input.serviceType === "move_in_out";
  const isDeepClean = input.serviceType === "deep_clean";
  const isDeepCleanScope = isDeepClean || isMoveInOut;
  const conditionMult = getConditionMultiplier(input.houseCondition, config);
  const petsCost = getPetsAddon(input.petsOption, config);
  const extrasLines = [];
  let extrasTotal = 0;
  if (isDeepCleanScope) {
    extrasLines.push({
      label: "Forno por dentro",
      amount: 0,
      included: true
    });
    extrasLines.push({
      label: "Janelas por dentro (abre e limpa o peitoril)",
      amount: 0,
      included: true
    });
  } else {
    if (input.extras.forno) {
      extrasTotal += config.extras.forno;
      extrasLines.push({
        label: "Forno por dentro",
        amount: config.extras.forno
      });
    }
    if (input.extras.janelas) {
      const qty = Math.max(1, Math.round(input.extras.windowCount || 1));
      const cost = qty * config.extras.janelaPorUnidade;
      extrasTotal += cost;
      extrasLines.push({
        label: `Janelas (${qty} \xD7 $${config.extras.janelaPorUnidade})`,
        amount: cost
      });
    }
  }
  if (isMoveInOut) {
    extrasLines.push({
      label: "Geladeira por dentro",
      amount: 0,
      included: true
    });
    extrasLines.push({
      label: "Arm\xE1rios por dentro",
      amount: 0,
      included: true
    });
  } else {
    if (input.extras.geladeira) {
      extrasTotal += config.extras.geladeira;
      extrasLines.push({
        label: "Geladeira por dentro",
        amount: config.extras.geladeira
      });
    }
    if (input.extras.armarios) {
      extrasTotal += config.extras.armarios;
      extrasLines.push({
        label: "Arm\xE1rios por dentro",
        amount: config.extras.armarios
      });
    }
  }
  if (input.extras.roupaDeCama) {
    const beds = Math.max(1, Math.round(input.extras.bedCount || 1));
    const cost = beds * config.extras.roupaDeCama;
    extrasTotal += cost;
    extrasLines.push({
      label: `Roupa de cama (${beds} ${beds === 1 ? "cama" : "camas"} \xD7 $${config.extras.roupaDeCama})`,
      amount: cost
    });
  }
  let baseAmount = 0;
  let primaryLabel = "";
  if (input.serviceType === "recorrente") {
    baseAmount = effectiveTier.primeiraLimpeza;
    primaryLabel = "Primeira limpeza";
  } else if (input.serviceType === "primeira_avulsa") {
    baseAmount = effectiveTier.primeiraLimpeza;
    primaryLabel = "Primeira limpeza avulsa";
  } else if (input.serviceType === "deep_clean") {
    baseAmount = effectiveTier.deepClean;
    primaryLabel = "Deep clean";
  } else {
    baseAmount = effectiveTier.deepClean * (1 + config.moveInOutPercent / 100);
    primaryLabel = `Move-in/Move-out (Deep clean + ${config.moveInOutPercent}%)`;
  }
  const conditionAmount = baseAmount * conditionMult;
  const primaryRaw = baseAmount + conditionAmount + petsCost + extrasTotal;
  const primaryTablePrice = roundToNearest5(primaryRaw);
  const promoPercent = parsePromoPercent(input.promoPercent);
  const promoVals = computePromoValues(primaryTablePrice, promoPercent);
  const deepCleanRangeMax = isDeepClean ? computeDeepCleanRangeMax(
    promoVals.effectiveDefaultPrimaryPrice,
    config.deepCleanRangeMarginPercent ?? 20
  ) : null;
  const primaryBreakdown = [
    {
      label: `Base (${effectiveTier.label})`,
      amount: Number(baseAmount.toFixed(2))
    }
  ];
  if (conditionAmount > 0) {
    primaryBreakdown.push({
      label: `Estado da casa (+${Math.round(conditionMult * 100)}%)`,
      amount: Number(conditionAmount.toFixed(2))
    });
  }
  if (petsCost > 0) {
    primaryBreakdown.push({
      label: input.petsOption === "um" ? "Pets (1 pet)" : "Pets (2+ pets)",
      amount: petsCost
    });
  }
  primaryBreakdown.push(...extrasLines);
  if (input.serviceType === "recorrente") {
    const freqBase = effectiveTier[input.frequency];
    const recurringConditionAmount = freqBase * conditionMult;
    const recurringRaw = freqBase + recurringConditionAmount + petsCost;
    const recurringTablePrice = roundToNearest5(recurringRaw);
    const recurringBreakdown = [
      {
        label: `Base ${FREQUENCY_LABELS[input.frequency]} (${effectiveTier.label})`,
        amount: freqBase
      }
    ];
    if (recurringConditionAmount > 0) {
      recurringBreakdown.push({
        label: `Estado da casa (+${Math.round(conditionMult * 100)}%)`,
        amount: Number(recurringConditionAmount.toFixed(2))
      });
    }
    if (petsCost > 0) {
      recurringBreakdown.push({
        label: input.petsOption === "um" ? "Pets (1 pet)" : "Pets (2+ pets)",
        amount: petsCost
      });
    }
    const biweeklyTablePrice = input.frequency === "mensal" ? roundToNearest5(
      effectiveTier.quinzenal + effectiveTier.quinzenal * conditionMult + petsCost
    ) : null;
    return {
      isRecurring: true,
      isVisitaAvulsa: false,
      isDeepCleanScope: false,
      selectedTier,
      effectiveTier,
      tierUpgradedBySqFt,
      sqFtThreshold,
      parsedSqFt,
      primaryTablePrice,
      promoPercent,
      ...promoVals,
      deepCleanRangeMax: null,
      primaryLabel,
      primaryBreakdown,
      recurringTablePrice,
      biweeklyTablePrice,
      recurringLabel: `Recorrente (${FREQUENCY_LABELS[input.frequency]})`,
      recurringBreakdown
    };
  }
  return {
    isRecurring: false,
    isVisitaAvulsa: false,
    isDeepCleanScope,
    selectedTier,
    effectiveTier,
    tierUpgradedBySqFt,
    sqFtThreshold,
    parsedSqFt,
    primaryTablePrice,
    promoPercent,
    ...promoVals,
    deepCleanRangeMax,
    primaryLabel,
    primaryBreakdown,
    recurringTablePrice: null,
    biweeklyTablePrice: null,
    recurringLabel: null,
    recurringBreakdown: []
  };
}

// src/utils/storage.ts
var VALID_ORIGINS = new Set(LEAD_ORIGIN_OPTIONS);
var VALID_STAGES = new Set(NEGOTIATION_STAGES);
var VALID_OBJECTIONS = new Set(
  OBJECTION_OPTIONS.map((o) => o.id)
);
var VALID_COPILOT_OBJECTIONS = /* @__PURE__ */ new Set([
  ...OBJECTION_OPTIONS.map((o) => o.id),
  "duvida_sem_objeccao"
]);
function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}
function isFiniteNonNeg(val) {
  return typeof val === "number" && Number.isFinite(val) && val >= 0;
}
function isValidBasePricingShape(candidate) {
  if (!isPlainObject(candidate)) return false;
  if ("minimo" in candidate) return false;
  const tiers = candidate.tiers;
  if (!Array.isArray(tiers) || tiers.length !== DEFAULT_PRICING_CONFIG.tiers.length) {
    return false;
  }
  for (const tier of tiers) {
    if (!isPlainObject(tier)) return false;
    if ("minimo" in tier) return false;
    if (typeof tier.id !== "string" || !tier.id) return false;
    if (typeof tier.label !== "string" || !tier.label) return false;
    if (!isFiniteNonNeg(tier.refSqFt) || tier.refSqFt <= 0 || !isFiniteNonNeg(tier.semanal) || !isFiniteNonNeg(tier.quinzenal) || !isFiniteNonNeg(tier.mensal) || !isFiniteNonNeg(tier.primeiraLimpeza) || !isFiniteNonNeg(tier.deepClean)) {
      return false;
    }
  }
  if (!isFiniteNonNeg(candidate.moveInOutPercent)) return false;
  const extras = candidate.extras;
  if (!isPlainObject(extras) || !isFiniteNonNeg(extras.forno) || !isFiniteNonNeg(extras.geladeira) || !isFiniteNonNeg(extras.janelaPorUnidade) || !isFiniteNonNeg(extras.armarios) || !isFiniteNonNeg(extras.roupaDeCama)) {
    return false;
  }
  const visitaAvulsa = candidate.visitaAvulsa;
  if (!isPlainObject(visitaAvulsa) || !isFiniteNonNeg(visitaAvulsa.fogaoEForno) || !isFiniteNonNeg(visitaAvulsa.geladeira) || !isFiniteNonNeg(visitaAvulsa.fornoEGeladeira) || !isFiniteNonNeg(visitaAvulsa.soJanelasMinimo)) {
    return false;
  }
  const negotiation = candidate.negotiation;
  if (!isPlainObject(negotiation) || !isFiniteNonNeg(negotiation.competitiveDiscountPercent) || !isFiniteNonNeg(negotiation.minimumFloorPercent) || !isFiniteNonNeg(negotiation.twoHourPackagePrice) || typeof negotiation.defaultHibernateDate !== "string" || !isPlainObject(negotiation.seasonalPromo) || typeof negotiation.seasonalPromo.active !== "boolean" || typeof negotiation.seasonalPromo.name !== "string" || !isFiniteNonNeg(negotiation.seasonalPromo.percent) || typeof negotiation.seasonalPromo.expiresAt !== "string") {
    return false;
  }
  return true;
}
function sanitizeCompanyFacts(rawFacts) {
  const raw = typeof rawFacts === "string" && rawFacts.trim() ? rawFacts : DEFAULT_COMPANY_FACTS;
  const cleaned = raw.replace(/[^.\n]*\b24\s*h(?:oras?|ours?)?\b[^.\n]*(?:\.|$)/gi, " ").replace(
    /[^.\n]*\b(?:volt(?:ar|o|amos|aremos)|retorn(?:ar|o|amos|aremos))\b[^.\n]*\b(?:corrigir|arrumar|refazer|sem\s+custo|sem\s+cobrar|gratuit\w*|gr[aá]tis)\b[^.\n]*(?:\.|$)/gi,
    " "
  ).replace(
    /[^.\n]*\bgarantia\s+(?:de\s+satisfa[cç][aã]o|de\s+24\s*h(?:oras?)?|do\s+servi[cç]o|de\s+re-?limpeza)\b[^.\n]*(?:\.|$)/gi,
    " "
  ).replace(/[ \t]{2,}/g, " ").replace(/\s+\./g, ".").replace(/\n{3,}/g, "\n\n").trim();
  return cleaned || DEFAULT_COMPANY_FACTS;
}
function sanitizeReviewLink(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:" ? trimmed : "";
  } catch {
    return "";
  }
}
function upgradePricingConfig(candidate) {
  if (!isValidBasePricingShape(candidate)) return null;
  return {
    ...candidate,
    conditionModeratePercent: isFiniteNonNeg(candidate.conditionModeratePercent) ? candidate.conditionModeratePercent : DEFAULT_PRICING_CONFIG.conditionModeratePercent,
    conditionHeavyPercent: isFiniteNonNeg(candidate.conditionHeavyPercent) ? candidate.conditionHeavyPercent : DEFAULT_PRICING_CONFIG.conditionHeavyPercent,
    petOnePrice: isFiniteNonNeg(candidate.petOnePrice) ? candidate.petOnePrice : DEFAULT_PRICING_CONFIG.petOnePrice,
    petTwoPlusPrice: isFiniteNonNeg(candidate.petTwoPlusPrice) ? candidate.petTwoPlusPrice : DEFAULT_PRICING_CONFIG.petTwoPlusPrice,
    deepCleanRangeMarginPercent: isFiniteNonNeg(candidate.deepCleanRangeMarginPercent) ? candidate.deepCleanRangeMarginPercent : DEFAULT_PRICING_CONFIG.deepCleanRangeMarginPercent,
    defaultDayOption1: typeof candidate.defaultDayOption1 === "string" && candidate.defaultDayOption1.trim() ? candidate.defaultDayOption1 : DEFAULT_PRICING_CONFIG.defaultDayOption1,
    defaultDayOption2: typeof candidate.defaultDayOption2 === "string" && candidate.defaultDayOption2.trim() ? candidate.defaultDayOption2 : DEFAULT_PRICING_CONFIG.defaultDayOption2,
    cityFixedDays: Array.isArray(candidate.cityFixedDays) ? candidate.cityFixedDays.filter(
      (item) => isPlainObject(item) && typeof item.city === "string" && Boolean(item.city.trim())
    ).map((item) => ({
      city: formatOfficialCityName(String(item.city).split(",")[0] || ""),
      weekday: normalizeWeekdayName(
        typeof item.weekday === "string" ? item.weekday : "Thursday",
        "Thursday"
      )
    })).filter((item) => Boolean(item.city)) : [...DEFAULT_CITY_FIXED_DAYS],
    companyFacts: sanitizeCompanyFacts(candidate.companyFacts),
    serviceBaseLocation: typeof candidate.serviceBaseLocation === "string" && candidate.serviceBaseLocation.trim() ? candidate.serviceBaseLocation : DEFAULT_PRICING_CONFIG.serviceBaseLocation,
    serviceMaxRadiusMiles: isFiniteNonNeg(candidate.serviceMaxRadiusMiles) && candidate.serviceMaxRadiusMiles > 0 ? candidate.serviceMaxRadiusMiles : DEFAULT_PRICING_CONFIG.serviceMaxRadiusMiles,
    servedCities: Array.isArray(candidate.servedCities) ? Array.from(
      new Set(
        candidate.servedCities.filter((c) => typeof c === "string").map((c) => formatOfficialCityName(c.split(",")[0] || "")).filter(Boolean)
      )
    ) : [...DEFAULT_PRICING_CONFIG.servedCities],
    recordVersion: typeof candidate.recordVersion === "number" && Number.isInteger(candidate.recordVersion) && candidate.recordVersion >= 1 ? candidate.recordVersion : void 0,
    updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : void 0,
    updatedByEmail: typeof candidate.updatedByEmail === "string" ? candidate.updatedByEmail : void 0,
    teamWhatsAppNumbers: Array.isArray(candidate.teamWhatsAppNumbers) ? Array.from(
      new Set(
        candidate.teamWhatsAppNumbers.filter((n) => typeof n === "string").map((n) => n.trim()).filter((n) => n.replace(/\D/g, "").length >= 10)
      )
    ) : [],
    googleReviewLink: sanitizeReviewLink(candidate.googleReviewLink),
    homeStartAddress: typeof candidate.homeStartAddress === "string" ? candidate.homeStartAddress.trim().slice(0, 200) : ""
  };
}
var MAPS_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1e3;

// src/utils/facebookLeads.ts
var SIMPLE_QUESTION_RES = [
  /\bhow\s+often\b|\bfrequen/i,
  /\bwhen\b/i,
  /\bzip\b|\bpostal\b/i,
  /\bcity\b|\btown\b/i,
  /\bdeep\s*clean|\bmove[-\s]*(in|out)\b|\btype\s+of\s+(cleaning|service)\b/i
];
function isSimpleQuestion(question) {
  const q = question.toLowerCase();
  const mentionsBed = /\bbedroom|\bbeds?\b|\bquarto/.test(q);
  const mentionsBath = /\bbathroom|\bbaths?\b|\bbanheiro/.test(q);
  if (mentionsBed !== mentionsBath) return true;
  if (mentionsBed && mentionsBath) return false;
  return SIMPLE_QUESTION_RES.some((re) => re.test(q));
}
function oneLine(text) {
  return text.replace(/\s+/g, " ").trim();
}
function buildLeadTextForParser(lead) {
  const lines = [];
  if (lead.name) lines.push(`Full name: ${oneLine(lead.name)}`);
  if (lead.phone) lines.push(`Phone: ${oneLine(lead.phone)}`);
  if (lead.email) lines.push(`Email: ${oneLine(lead.email)}`);
  if (lead.city) lines.push(`City: ${oneLine(lead.city)}`);
  if (lead.zip) lines.push(`ZIP code: ${oneLine(lead.zip)}`);
  for (const { question, answer } of lead.answers) {
    const a = oneLine(answer);
    if (!a) continue;
    if (isSimpleQuestion(question)) {
      lines.push(`${oneLine(question).replace(/:/g, " ")}: ${a}`);
    } else {
      lines.push(a.replace(/:/g, " -"));
    }
  }
  return lines.join("\n");
}
function extractAdCode(adName) {
  const first = (adName || "").split("|")[0].trim();
  return first.length <= 24 ? first : first.slice(0, 24);
}
function buildStreetAddress(lead) {
  return oneLine(lead.street || "");
}

// src/utils/localLeadParser.ts
function extractQAPairs(rawText) {
  const lines = rawText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const pairs = [];
  const unmatchedLines = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const colonMatch = line.match(/^([^:\n]+?):\s*(.*)$/);
    if (colonMatch) {
      const question = colonMatch[1].trim();
      let answer = colonMatch[2].trim();
      if (!answer && i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        if (!/^[^:\n]+?:\s*/.test(nextLine) && !/^.+\?\s+/.test(nextLine)) {
          answer = nextLine.trim();
          i++;
        }
      }
      if (answer) {
        pairs.push({ question, answer });
      }
      continue;
    }
    const qMarkMatch = line.match(/^(.+\?)\s+(.+)$/);
    if (qMarkMatch) {
      pairs.push({
        question: qMarkMatch[1].trim(),
        answer: qMarkMatch[2].trim()
      });
      continue;
    }
    unmatchedLines.push(line);
  }
  return { pairs, unmatchedLines };
}
function parseRoomCount(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/4\s*\+/i.test(trimmed)) {
    return 4;
  }
  const numMatch = trimmed.match(/\d+/);
  if (!numMatch) return null;
  const val = parseInt(numMatch[0], 10);
  if (!Number.isFinite(val) || val <= 0) return null;
  return val;
}
function parseFrequencyValue(raw) {
  const lower = raw.toLowerCase();
  if (/\b(bi[-\s]?weekly|every\s*(2|two)\s*weeks|quinzenal)\b/.test(lower)) {
    return "quinzenal";
  }
  if (/\b(weekly|every\s*week|semanal)\b/.test(lower)) {
    return "semanal";
  }
  if (/\b(monthly|once\s*a\s*month|every\s*month|mensal)\b/.test(lower)) {
    return "mensal";
  }
  if (/\b(one[-\s]?time|just\s*once|single(\s*visit)?|once|avulsa|unica|única)\b/.test(
    lower
  )) {
    return "unica";
  }
  return "nao_informado";
}
function extractPromoDetails(question, answer) {
  const combined = `${question} ${answer}`;
  const lowerAnswer = answer.trim().toLowerCase();
  if (/^(no|não|nao|none|n\/a)\b/.test(lowerAnswer)) {
    return { active: false, percent: null, name: "" };
  }
  const pctMatch = combined.match(/(\d+(?:[.,]\d+)?)\s*%/) || combined.match(/(\d+(?:[.,]\d+)?)\s*percent/i);
  const percent = pctMatch ? Math.min(100, Math.max(0, Number(pctMatch[1].replace(",", ".")))) : null;
  const hasPromoKeyword = /(offer|discount|promo|promocao|promoção|coupon|cupom|off\b|%)/i.test(
    combined
  );
  if (!hasPromoKeyword && percent === null) {
    return { active: false, percent: null, name: "" };
  }
  const isPositiveAnswer = percent !== null || /^(yes|sim|yeah|yep|y|true|sure|claim|interested)/i.test(lowerAnswer) || /(off|discount|offer)/i.test(lowerAnswer);
  if (!isPositiveAnswer) {
    return { active: false, percent: null, name: "" };
  }
  const knownEventMatch = combined.match(
    /\b(Thanksgiving|Black\s*Friday|Cyber\s*Monday|Christmas|Holiday|New\s*Year(?:'s)?|Spring|Summer|Fall|Autumn|Winter|Easter|Halloween|Valentine(?:'s)?|Mother'?s\s*Day|Father'?s\s*Day|Memorial\s*Day|Labor\s*Day|First[-\s]?Time)\b/i
  );
  return {
    active: true,
    percent: Number.isFinite(percent) ? percent : null,
    name: knownEventMatch ? knownEventMatch[1] : ""
  };
}
function parseLeadLocally(rawText) {
  const payload = {
    nome: "",
    telefone: "",
    email: "",
    zip_code: "",
    cidade: "",
    data_desejada: "",
    melhor_contato: "",
    quartos: null,
    banheiros: null,
    frequencia: "nao_informado",
    tipo: "nao_informado",
    promocao: false,
    promocao_percentual: null,
    promocao_nome: "",
    observacoes: ""
  };
  let matchedFieldsCount = 0;
  const matchedKeys = /* @__PURE__ */ new Set();
  const notesParts = [];
  const markMatched = (key) => {
    if (!matchedKeys.has(key)) {
      matchedKeys.add(key);
      matchedFieldsCount++;
    }
  };
  const { pairs, unmatchedLines } = extractQAPairs(rawText);
  for (const { question, answer } of pairs) {
    const q = question.toLowerCase();
    if (/\bfull\s*name\b|\bfirst\s*name\b|\byour\s*name\b|^name\??$|\bnome\b/.test(
      q
    )) {
      payload.nome = answer;
      markMatched("nome");
      continue;
    }
    if (/\bphone\b|\btelefone\b|\bwhatsapp\b|\bmobile\b|\bcell\b/.test(q)) {
      payload.telefone = answer;
      markMatched("telefone");
      continue;
    }
    if (/\be-?mail\b/.test(q)) {
      payload.email = answer;
      markMatched("email");
      continue;
    }
    if (/\bzip(\s*code)?\b|\bpostal\b|\bpost\s*code\b|\bcep\b/.test(q)) {
      const zipMatch = answer.match(/\b\d{5}\b/);
      const zip = zipMatch ? zipMatch[0] : answer.trim();
      payload.zip_code = zip;
      markMatched("zip_code");
      if (!payload.cidade) {
        const deduced = inferConnecticutCityFromZip(zip);
        if (deduced) {
          payload.cidade = deduced;
        }
      }
      continue;
    }
    if (/\bcity\b|\btown\b|\bcidade\b/.test(q)) {
      const city = formatOfficialCityName(answer);
      if (city) {
        payload.cidade = city;
        markMatched("cidade");
      }
      continue;
    }
    if (/\bwhen\s+do\s+you\s+need\b|\bwhen\s+would\s+you\b|\bpreferred\s+date\b|\bdata(\s+desejada)?\b|\bwhen\b/.test(
      q
    )) {
      payload.data_desejada = answer;
      markMatched("data_desejada");
      continue;
    }
    if (/\bbest\s+way\s+to\s+reach\b|\bpreferred\s+contact\b|\bcontact\s+method\b|\bmelhor\s+(forma\s+de\s+)?contato\b/.test(
      q
    )) {
      payload.melhor_contato = answer;
      markMatched("melhor_contato");
      continue;
    }
    if (/\bbathroom|\bbaths\b|\bbanheiro/.test(q)) {
      const baths = parseRoomCount(answer);
      if (baths !== null) {
        payload.banheiros = baths;
        markMatched("banheiros");
      }
      continue;
    }
    if (/\bbedroom|\bbeds\b|\bquarto/.test(q)) {
      const beds = parseRoomCount(answer);
      if (beds !== null) {
        payload.quartos = beds;
        markMatched("quartos");
      }
      continue;
    }
    if (/\bhow\s+often\b|\bfrequency\b|\bfrequencia|\bfrequência/.test(q)) {
      const freq = parseFrequencyValue(answer);
      if (freq !== "nao_informado") {
        payload.frequencia = freq;
        markMatched("frequencia");
        if (payload.tipo === "nao_informado" && (freq === "semanal" || freq === "quinzenal" || freq === "mensal")) {
          payload.tipo = "recorrente";
        }
      }
      continue;
    }
    if (/\bdeep\s*clean(ing)?\b/.test(q)) {
      if (/^(yes|sim|yeah|yep|y|true|sure)\b/i.test(answer)) {
        payload.tipo = "deep_clean";
        markMatched("tipo");
      } else if (/^(no|não|nao)\b/i.test(answer)) {
        markMatched("deep_clean_answered");
      }
      continue;
    }
    if (/\bmove[-\s]*(in|out)\b/.test(q)) {
      if (/^(yes|sim|yeah|yep|y|true)\b/i.test(answer)) {
        payload.tipo = "move_in_out";
        markMatched("tipo");
      }
      continue;
    }
    if (/(offer|discount|promo|cupom|%)/i.test(`${question} ${answer}`)) {
      const promo = extractPromoDetails(question, answer);
      if (promo.active) {
        payload.promocao = true;
        payload.promocao_percentual = promo.percent;
        payload.promocao_nome = promo.name;
        markMatched("promocao");
      } else if (/^(no|não|nao|none)\b/i.test(answer)) {
        markMatched("promocao_answered");
      }
      continue;
    }
    notesParts.push(`${question}: ${answer}`);
  }
  const textNorm = rawText.trim();
  if (!payload.email) {
    const emailMatch = textNorm.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (emailMatch) {
      payload.email = emailMatch[0];
      markMatched("email");
    }
  }
  if (!payload.telefone) {
    const phoneMatch = textNorm.match(
      /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/
    );
    if (phoneMatch) {
      payload.telefone = phoneMatch[0].trim();
      markMatched("telefone");
    }
  }
  if (!payload.zip_code) {
    const zipMatch = textNorm.match(/\b(06\d{3})\b/);
    if (zipMatch) {
      payload.zip_code = zipMatch[1];
      markMatched("zip_code");
      if (!payload.cidade) {
        const deduced = inferConnecticutCityFromZip(zipMatch[1]);
        if (deduced) {
          payload.cidade = deduced;
        }
      }
    }
  }
  if (payload.quartos === null) {
    const bedMatch = textNorm.match(
      /\b(\d+\+?)\s*(?:bed(?:room)?s?|bd|br|quartos?)\b/i
    );
    if (bedMatch) {
      const beds = parseRoomCount(bedMatch[1]);
      if (beds !== null) {
        payload.quartos = beds;
        markMatched("quartos");
      }
    }
  }
  if (payload.banheiros === null) {
    const bathMatch = textNorm.match(
      /\b(\d+(?:[.,]5)?\+?)\s*(?:bath(?:room)?s?|ba|banheiros?)\b/i
    );
    if (bathMatch) {
      const baths = parseRoomCount(bathMatch[1]);
      if (baths !== null) {
        payload.banheiros = baths;
        markMatched("banheiros");
      }
    }
  }
  if (payload.tipo === "nao_informado") {
    if (/\bmove[-\s]*(?:in|out)\b/i.test(textNorm)) {
      payload.tipo = "move_in_out";
      markMatched("tipo");
    } else if (/\bdeep\s*clean(?:ing)?\b/i.test(textNorm)) {
      payload.tipo = "deep_clean";
      markMatched("tipo");
    }
  }
  if (payload.frequencia === "nao_informado") {
    const freeFreq = parseFrequencyValue(textNorm);
    if (freeFreq !== "nao_informado") {
      payload.frequencia = freeFreq;
      markMatched("frequencia");
      if (payload.tipo === "nao_informado" && (freeFreq === "semanal" || freeFreq === "quinzenal" || freeFreq === "mensal")) {
        payload.tipo = "recorrente";
      }
    }
  }
  if (!payload.nome) {
    const nameMatch = textNorm.match(
      /(?:my\s+name\s+is|i'?m|meu\s+nome\s+[eé])\s+([A-ZÀ-ÿ][a-zà-ÿ]+(?:\s+[A-ZÀ-ÿ][a-zà-ÿ]+)?)/i
    );
    if (nameMatch) {
      payload.nome = nameMatch[1].trim();
      markMatched("nome");
    }
  }
  if (!payload.promocao) {
    const promo = extractPromoDetails("", rawText);
    if (promo.active && promo.percent !== null) {
      payload.promocao = true;
      payload.promocao_percentual = promo.percent;
      payload.promocao_nome = promo.name;
      markMatched("promocao");
    }
  }
  if (unmatchedLines.length > 0 && pairs.length > 0) {
    notesParts.push(...unmatchedLines);
  }
  if (notesParts.length > 0) {
    payload.observacoes = notesParts.join(" | ");
  }
  return { payload, matchedFieldsCount };
}

// src/utils/leadInputFromParsed.ts
function applyParsedPayloadToInput(prev, payload, config) {
  const zipCode = (payload.zip_code ?? "").trim();
  const rawCity = formatOfficialCityName(payload.cidade ?? "");
  const deducedCity = rawCity || inferConnecticutCityFromZip(zipCode);
  const formattedCity = deducedCity ? formatOfficialCityName(deducedCity) : "";
  const quartos = typeof payload.quartos === "number" && Number.isFinite(payload.quartos) ? payload.quartos : null;
  const banheiros = typeof payload.banheiros === "number" && Number.isFinite(payload.banheiros) ? payload.banheiros : null;
  const mappedTierId = mapRoomsToTierId(quartos, banheiros, config.tiers);
  const rawFreq = payload.frequencia && payload.frequencia !== "nao_informado" ? payload.frequencia : "";
  const rawTipo = payload.tipo && payload.tipo !== "nao_informado" ? payload.tipo : "";
  let nextServiceType = prev.serviceType;
  let serviceIdentified = false;
  if (rawTipo === "recorrente" || rawTipo === "deep_clean" || rawTipo === "move_in_out" || rawTipo === "visita_avulsa") {
    nextServiceType = rawTipo;
    serviceIdentified = true;
  } else if (rawFreq === "semanal" || rawFreq === "quinzenal" || rawFreq === "mensal") {
    nextServiceType = "recorrente";
    serviceIdentified = true;
  } else if (rawFreq === "unica") {
    nextServiceType = "primeira_avulsa";
    serviceIdentified = true;
  }
  let nextFrequency = prev.frequency;
  let frequencyIdentified = false;
  if (rawFreq === "semanal" || rawFreq === "quinzenal" || rawFreq === "mensal") {
    nextFrequency = rawFreq;
    frequencyIdentified = true;
  }
  const promoActive = Boolean(payload.promocao);
  const promoPct = promoActive && typeof payload.promocao_percentual === "number" && payload.promocao_percentual > 0 ? String(payload.promocao_percentual) : "";
  const promoLabel = promoActive ? (payload.promocao_nome ?? "").trim() : "";
  const nome = (payload.nome ?? "").trim();
  const telefone = (payload.telefone ?? "").trim();
  const email = (payload.email ?? "").trim();
  const dataDesejada = (payload.data_desejada ?? "").trim();
  const melhorContato = (payload.melhor_contato ?? "").trim();
  const observacoes = (payload.observacoes ?? "").trim();
  const missing = /* @__PURE__ */ new Set();
  if (!nome) missing.add("clientName");
  if (!telefone) missing.add("phone");
  if (!email) missing.add("email");
  if (!zipCode) missing.add("zipCode");
  if (!formattedCity) missing.add("city");
  if (!dataDesejada) missing.add("desiredDate");
  if (!melhorContato) missing.add("bestContact");
  if (!mappedTierId) missing.add("selectedTierId");
  if (!serviceIdentified) missing.add("serviceType");
  if (nextServiceType === "recorrente" && !frequencyIdentified) missing.add("frequency");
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
      promoName: promoLabel
    },
    missing
  };
}

// server/promotionRules.ts
var DEFAULT_PROMOTIONS = [
  {
    id: "geladeira-por-dentro",
    name: "Geladeira por dentro",
    active: true,
    type: "brinde",
    giftEn: "the inside of your fridge",
    giftPt: "a geladeira por dentro",
    percent: 0,
    amountOff: 0,
    firstCleaningOnly: true,
    leadsFrom: "2026-12-08",
    expiresAt: "",
    skipIfExtra: "geladeira"
  }
];
var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function promotionProblems(promo) {
  const problems = [];
  if (promo.type === "brinde" && (!promo.giftEn || !promo.giftPt)) {
    problems.push("escreva o brinde em ingl\xEAs e em portugu\xEAs");
  }
  if (promo.type === "percent" && !(promo.percent > 0)) problems.push("informe a % de desconto");
  if (promo.type === "dollar_off" && !(promo.amountOff > 0)) problems.push("informe o valor em $");
  if (promo.leadsFrom && promo.expiresAt && promo.expiresAt < promo.leadsFrom) {
    problems.push("a data final est\xE1 antes da data inicial");
  }
  return problems;
}
function ctDateString(date) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(date);
    return DATE_RE.test(parts) ? parts : date.toISOString().slice(0, 10);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}
function pickPromotionForLead(promotions, ctx = {}) {
  const now = ctx.now || /* @__PURE__ */ new Date();
  const today = ctDateString(now);
  const createdMs = ctx.leadCreatedAt ? Date.parse(ctx.leadCreatedAt) : NaN;
  const leadDay = ctDateString(Number.isFinite(createdMs) ? new Date(createdMs) : now);
  const extras = new Set((ctx.extrasIncluded || []).map((e) => e.toLowerCase()));
  for (const promo of promotions) {
    if (!promo.active || promotionProblems(promo).length > 0) continue;
    if (promo.expiresAt && today > promo.expiresAt) continue;
    if (promo.leadsFrom && leadDay < promo.leadsFrom) continue;
    if (promo.firstCleaningOnly && ctx.isSingleTask) continue;
    if (promo.type === "brinde" && promo.skipIfExtra && extras.has(promo.skipIfExtra)) continue;
    return promo;
  }
  return null;
}
function discountedPrice(promo, price) {
  if (!promo || typeof price !== "number" || !Number.isFinite(price) || price <= 0) return null;
  if (promo.type === "percent") return Math.max(0, Math.round(price * (1 - promo.percent / 100)));
  if (promo.type === "dollar_off") return Math.max(0, Math.round(price - promo.amountOff));
  return null;
}
function promotionSentence(promo, options) {
  if (!promo) return { en: "", pt: "" };
  const firstEn = promo.firstCleaningOnly && !options.singleVisit ? "the first one" : "it";
  const firstPt = promo.firstCleaningOnly && !options.singleVisit ? "Na primeira limpeza" : "Na limpeza";
  if (promo.type === "brinde") {
    return {
      en: ` Plus, ${firstEn} includes ${promo.giftEn} as a gift.`,
      pt: ` ${firstPt} ${promo.giftPt} vai de presente.`
    };
  }
  const finalPrice = discountedPrice(promo, options.finalPrimary);
  if (finalPrice === null) return { en: "", pt: "" };
  const subjectEn = promo.firstCleaningOnly && !options.singleVisit ? "your first cleaning" : "your cleaning";
  const subjectPt = promo.firstCleaningOnly && !options.singleVisit ? "a primeira limpeza" : "a limpeza";
  return {
    en: ` With our ${promo.name} offer, ${subjectEn} comes to $${finalPrice}.`,
    pt: ` Com a promo\xE7\xE3o ${promo.name}, ${subjectPt} fica $${finalPrice}.`
  };
}

// server/firstQuote/promotionsShim.ts
var current = DEFAULT_PROMOTIONS.map((p) => ({ ...p }));
function setServerPromotions(list) {
  current = list.map((p) => ({ ...p }));
}
function getCachedPromotions() {
  return current;
}

// src/utils/messageBuilder.ts
var FREQUENCY_PT = {
  semanal: "semanal",
  quinzenal: "quinzenal",
  mensal: "mensal"
};
function countWords(text) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}
function getBedroomCount(tierId, tierLabel) {
  const idMatch = /^(\d+)/.exec(tierId.trim());
  if (idMatch) return idMatch[1];
  const labelMatch = /^(\d+)/.exec(tierLabel.trim());
  if (labelMatch) return labelMatch[1];
  return "2";
}
function formatOriginEn(origin) {
  if (!origin) return "on [Origem]";
  switch (origin) {
    case "Facebook":
      return "through our Facebook ad";
    case "Thumbtack":
      return "on Thumbtack";
    case "Nextdoor":
      return "on Nextdoor";
    case "Site":
      return "on our website";
    case "Liga\xE7\xE3o":
      return "on the phone";
    case "Indica\xE7\xE3o":
      return "on a referral";
    case "Grupo do Facebook":
      return "in a Facebook group";
    case "WhatsApp":
      return "on WhatsApp";
    case "SMS":
      return "by text";
    case "Outro":
      return "on our form";
    default:
      return `on ${origin}`;
  }
}
function formatOriginPt(origin) {
  if (!origin) return "por [Origem]";
  switch (origin) {
    case "Facebook":
      return "pelo nosso an\xFAncio no Facebook";
    case "Thumbtack":
      return "pelo Thumbtack";
    case "Nextdoor":
      return "pelo Nextdoor";
    case "Site":
      return "pelo site";
    case "Liga\xE7\xE3o":
      return "por liga\xE7\xE3o";
    case "Indica\xE7\xE3o":
      return "por indica\xE7\xE3o";
    case "Grupo do Facebook":
      return "num grupo do Facebook";
    case "WhatsApp":
      return "pelo WhatsApp";
    case "SMS":
      return "por mensagem de texto";
    case "Outro":
      return "por outro canal";
    default:
      return `por ${origin}`;
  }
}
function normalizeCityKey(raw) {
  const cleaned = formatOfficialCityName(raw.split(",")[0] || "");
  return cleaned.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
function isCityInServedList(city, servedCities = []) {
  const target = normalizeCityKey(city);
  if (!target) return false;
  return servedCities.some((item) => normalizeCityKey(item) === target);
}
function formatExtrasEn(input, mode, compact = false) {
  const items = [];
  if (mode === "standard" && input.extras.forno) {
    items.push(compact ? "oven" : "inside oven");
  }
  if (mode !== "move_in_out" && input.extras.geladeira) {
    items.push(compact ? "fridge" : "inside fridge");
  }
  if (mode === "standard" && input.extras.janelas) {
    const qty = Math.max(1, Math.round(input.extras.windowCount || 1));
    items.push(`${qty} window${qty > 1 ? "s" : ""}`);
  }
  if (mode !== "move_in_out" && input.extras.armarios) {
    items.push(compact ? "cabinets" : "inside cabinets");
  }
  if (input.extras.roupaDeCama) {
    items.push("bed linens");
  }
  return items.length > 0 ? items.join(", ") : "";
}
function formatExtrasPt(input, mode) {
  const items = [];
  if (mode === "standard" && input.extras.forno) items.push("forno por dentro");
  if (mode !== "move_in_out" && input.extras.geladeira) {
    items.push("geladeira por dentro");
  }
  if (mode === "standard" && input.extras.janelas) {
    const qty = Math.max(1, Math.round(input.extras.windowCount || 1));
    items.push(`${qty} janela${qty > 1 ? "s" : ""} e peitoris`);
  }
  if (mode !== "move_in_out" && input.extras.armarios) {
    items.push("arm\xE1rios por dentro");
  }
  if (input.extras.roupaDeCama) {
    const beds = Math.max(1, Math.round(input.extras.bedCount || 1));
    items.push(`roupa de cama (${beds} cama${beds > 1 ? "s" : ""})`);
  }
  return items.length > 0 ? items.join(", ") : "";
}
var QUOTE_WORD_LIMIT = 60;
var QUOTE_WORD_LIMIT_WITH_GIFT = 72;
function pickWithinWordLimit(candidates, maxWords = 60) {
  for (const candidate of candidates) {
    if (countWords(candidate) <= maxWords) {
      return candidate;
    }
  }
  return candidates[candidates.length - 1];
}
function buildQuoteMessages(input, calc, finalPrimaryPrice, finalRecurringPrice, deepCleanRangeMarginPercent = 20, servedCities = [], referenceDate = /* @__PURE__ */ new Date(), cityFixedDays = DEFAULT_CITY_FIXED_DAYS, calendarAvailability, promotions = getCachedPromotions()) {
  const firstName = input.clientName.trim().split(/\s+/)[0] || "";
  const nameDisplay = firstName || "there";
  const greetingPt = firstName ? `Oi ${firstName},` : "Oi,";
  const originEn = formatOriginEn(input.origin);
  const originPt = formatOriginPt(input.origin);
  const firstSentenceEn = `Hi ${nameDisplay}, this is Dany from Dany Clean Pro. You requested a cleaning quote ${originEn}.`;
  const firstSentencePt = `${greetingPt} aqui \xE9 a Dany da Dany Clean Pro. Voc\xEA pediu um or\xE7amento de limpeza ${originPt}.`;
  const bedrooms = getBedroomCount(
    calc.effectiveTier.id,
    calc.effectiveTier.label
  );
  const bedroomWordPt = Number(bedrooms) === 1 ? "quarto" : "quartos";
  const officialCity = formatOfficialCityName(input.city);
  const inCityEn = officialCity ? ` in ${officialCity}` : "";
  const inCityPt = officialCity ? ` em ${officialCity}` : "";
  const homeScopeEn = `For your ${bedrooms}-bedroom home${inCityEn}`;
  const homeScopePt = `Para sua casa de ${bedrooms} ${bedroomWordPt}${inCityPt}`;
  const showNeighborhoodProof = Boolean(officialCity) && isCityInServedList(officialCity, servedCities);
  const proofEn = showNeighborhoodProof ? ` We already clean homes in ${officialCity}.` : "";
  const proofPt = showNeighborhoodProof ? ` J\xE1 limpamos casas em ${officialCity}.` : "";
  const extrasIncluded = [];
  if (input.extras.geladeira) extrasIncluded.push("geladeira");
  if (input.extras.forno) extrasIncluded.push("forno");
  if (input.extras.armarios) extrasIncluded.push("armarios");
  if (input.serviceType === "move_in_out") extrasIncluded.push("geladeira", "forno", "armarios");
  const activePromo = pickPromotionForLead(promotions, {
    leadCreatedAt: input.leadCreatedAt || null,
    now: referenceDate,
    extrasIncluded,
    isSingleTask: calc.isVisitaAvulsa
  });
  const promoSentence = promotionSentence(activePromo, {
    finalPrimary: finalPrimaryPrice,
    singleVisit: input.serviceType === "primeira_avulsa"
  });
  const giftEn = promoSentence.en;
  const giftPt = promoSentence.pt;
  const giftApplies = Boolean(giftEn);
  const wordLimit = giftApplies ? QUOTE_WORD_LIMIT_WITH_GIFT : QUOTE_WORD_LIMIT;
  const pick = (candidates) => pickWithinWordLimit(candidates, wordLimit);
  const resolvedCityDates = resolveDateOptionsForCity(
    officialCity,
    cityFixedDays,
    input.dayOption1,
    input.dayOption2,
    referenceDate
  );
  const [date1, date2] = resolvedCityDates.dates;
  const isCalendarVerified = Boolean(calendarAvailability?.verifiedAvailable) && (calendarAvailability?.verifiedSlots.length ?? 0) > 0;
  const verifiedSlots = isCalendarVerified ? calendarAvailability.verifiedSlots : [];
  let closingFullEn = "";
  let closingMediumEn = "";
  let closingCompactEn = "";
  let closingPt = "";
  if (isCalendarVerified && verifiedSlots.length >= 2) {
    closingFullEn = `I have an opening on ${verifiedSlots[0].en} or ${verifiedSlots[1].en}. Which works better for you?`;
    closingMediumEn = `I have an opening ${verifiedSlots[0].en} or ${verifiedSlots[1].en}. Which works better for you?`;
    closingCompactEn = `I have an opening ${verifiedSlots[0].en} or ${verifiedSlots[1].en}. Which works better for you?`;
    closingPt = `Tenho hor\xE1rio dispon\xEDvel em ${verifiedSlots[0].pt} ou ${verifiedSlots[1].pt}. Qual funciona melhor para voc\xEA?`;
  } else if (isCalendarVerified && verifiedSlots.length === 1) {
    closingFullEn = `I have an opening on ${verifiedSlots[0].en}. Does that work for you?`;
    closingMediumEn = `I have an opening ${verifiedSlots[0].en}. Does that work for you?`;
    closingCompactEn = `I have an opening ${verifiedSlots[0].en}. Does that work?`;
    closingPt = `Tenho hor\xE1rio dispon\xEDvel em ${verifiedSlots[0].pt}. Esse hor\xE1rio funciona para voc\xEA?`;
  } else {
    closingFullEn = `Would you prefer ${date1.en} or ${date2.en}, and what time works best so I can confirm availability?`;
    closingMediumEn = `Do you prefer ${date1.en} or ${date2.en}, and what time works best to confirm availability?`;
    closingCompactEn = `What day and time do you prefer so I can confirm availability?`;
    closingPt = `Qual dia e hor\xE1rio voc\xEA prefere (como ${date1.pt} ou ${date2.pt}) para eu confirmar a disponibilidade?`;
  }
  const hasPromo = calc.promoPercent > 0;
  const promoTagEn = hasPromo ? ` (${calc.promoPercent}% off)` : "";
  const promoTagPt = hasPromo ? input.promoName.trim() ? ` (${calc.promoPercent}% de desconto, ${input.promoName.trim()})` : ` (${calc.promoPercent}% de desconto)` : "";
  if (calc.isVisitaAvulsa) {
    let serviceEn = "";
    let servicePt = "";
    if (input.visitaAvulsaOption === "fogao_forno") {
      serviceEn = "stove and inside oven cleaning";
      servicePt = "limpeza de fog\xE3o e forno por dentro";
    } else if (input.visitaAvulsaOption === "geladeira") {
      serviceEn = "inside fridge cleaning";
      servicePt = "limpeza da geladeira por dentro";
    } else if (input.visitaAvulsaOption === "forno_geladeira") {
      serviceEn = "inside oven and fridge cleaning";
      servicePt = "limpeza de forno e geladeira por dentro";
    } else {
      const qty = Math.max(1, Math.round(input.extras.windowCount || 1));
      serviceEn = `window cleaning (${qty} window${qty > 1 ? "s" : ""})`;
      servicePt = `limpeza de janelas (${qty} janela${qty > 1 ? "s" : ""} e peitoris)`;
    }
    const english2 = pick([
      `${firstSentenceEn}

${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}${promoTagEn}.${proofEn} ${closingFullEn}`,
      `${firstSentenceEn}

${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}${promoTagEn}.${proofEn} ${closingMediumEn}`,
      `${firstSentenceEn}

${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}.${proofEn} ${closingCompactEn}`,
      `Hi ${nameDisplay}, Dany from Dany Clean Pro here. ${homeScopeEn}, ${serviceEn} is $${finalPrimaryPrice}. ${closingCompactEn}`
    ]);
    const portuguese2 = `${firstSentencePt}

${homeScopePt}, o servi\xE7o de ${servicePt} fica $${finalPrimaryPrice}${promoTagPt}.${proofPt} ${closingPt}`;
    return { english: english2, portuguese: portuguese2, maxWords: wordLimit };
  }
  if (input.serviceType === "recorrente") {
    const freqPt = FREQUENCY_PT[input.frequency];
    const hasReliableRecurring = typeof finalRecurringPrice === "number" && Number.isFinite(finalRecurringPrice) && finalRecurringPrice > 0;
    const recurringAmount = hasReliableRecurring ? finalRecurringPrice : null;
    const extrasFull2 = formatExtrasEn(input, "standard", false);
    const extrasCompact2 = formatExtrasEn(input, "standard", true);
    const extrasPt2 = formatExtrasPt(input, "standard");
    const extrasFullClause2 = extrasFull2 ? ` (including ${extrasFull2})` : "";
    const extrasCompactClause2 = extrasCompact2 ? ` (incl. ${extrasCompact2})` : "";
    const extrasLinePt = extrasPt2 ? ` (incluindo ${extrasPt2})` : "";
    if (input.frequency === "mensal") {
      const biweeklyOption = calc.biweeklyTablePrice ?? calc.effectiveTier.quinzenal;
      const biweeklyLongEn = `or $${biweeklyOption} a visit every other week`;
      const biweeklyShortEn = `or $${biweeklyOption} every other week`;
      const biweeklyClausePt = `ou $${biweeklyOption} por visita se preferir a cada duas semanas`;
      if (recurringAmount !== null) {
        const english4 = pick([
          `${firstSentenceEn}

${homeScopeEn}, your first cleaning${extrasFullClause2} is $${finalPrimaryPrice}${promoTagEn} and after that it's $${recurringAmount} once a month, ${biweeklyLongEn}.${giftEn}${proofEn} ${closingFullEn}`,
          `${firstSentenceEn}

${homeScopeEn}, your first cleaning${extrasCompactClause2} is $${finalPrimaryPrice}${promoTagEn}, then $${recurringAmount} a month, ${biweeklyLongEn}.${giftEn}${proofEn} ${closingMediumEn}`,
          `${firstSentenceEn}

${homeScopeEn}, the first cleaning is $${finalPrimaryPrice}${promoTagEn}, then $${recurringAmount} a month or $${biweeklyOption} every other week.${giftEn}${proofEn} ${closingMediumEn}`,
          `${firstSentenceEn}

${homeScopeEn}, first cleaning is $${finalPrimaryPrice}${promoTagEn}, monthly $${recurringAmount}, ${biweeklyShortEn}.${giftEn}${proofEn} ${closingCompactEn}`,
          `${firstSentenceEn}

${homeScopeEn}, first cleaning $${finalPrimaryPrice}, monthly $${recurringAmount}, ${biweeklyShortEn}.${giftEn}${proofEn} ${closingCompactEn}`,
          `Hi ${nameDisplay}, Dany from Dany Clean Pro here. ${bedrooms}-bedroom home${inCityEn}: first cleaning $${finalPrimaryPrice}, monthly $${recurringAmount}, ${biweeklyShortEn}. ${closingCompactEn}`
        ]);
        const portuguese4 = `${firstSentencePt}

${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt} e as visitas mensais ficam $${recurringAmount}, ${biweeklyClausePt}.${giftPt}${proofPt} ${closingPt}`;
        return { english: english4, portuguese: portuguese4, maxWords: wordLimit };
      }
      const english3 = pick([
        `${firstSentenceEn}

${homeScopeEn}, your first cleaning${extrasFullClause2} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm your monthly rate.${giftEn}${proofEn} ${closingFullEn}`,
        `${firstSentenceEn}

${homeScopeEn}, first cleaning${extrasCompactClause2} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm your monthly rate.${giftEn}${proofEn} ${closingCompactEn}`,
        `${firstSentenceEn}

${homeScopeEn}, first cleaning $${finalPrimaryPrice}, and I will confirm the monthly rate.${giftEn}${proofEn} ${closingCompactEn}`
      ]);
      const portuguese3 = `${firstSentencePt}

${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt}, e confirmo com voc\xEA o valor das visitas mensais.${giftPt}${proofPt} ${closingPt}`;
      return { english: english3, portuguese: portuguese3, maxWords: wordLimit };
    }
    if (recurringAmount !== null) {
      const recurringPhraseFullEn = input.frequency === "quinzenal" ? `after that it's $${recurringAmount} every other week` : `after that it's $${recurringAmount} a week`;
      const recurringPhraseShortEn = input.frequency === "quinzenal" ? `every other week is $${recurringAmount}` : `weekly is $${recurringAmount}`;
      const english3 = pick([
        `${firstSentenceEn}

${homeScopeEn}, your first cleaning${extrasFullClause2} is $${finalPrimaryPrice}${promoTagEn} and ${recurringPhraseFullEn}.${giftEn}${proofEn} ${closingFullEn}`,
        `${firstSentenceEn}

${homeScopeEn}, first cleaning${extrasCompactClause2} is $${finalPrimaryPrice}${promoTagEn} and ${recurringPhraseShortEn}.${giftEn}${proofEn} ${closingMediumEn}`,
        `${firstSentenceEn}

${homeScopeEn}, first cleaning is $${finalPrimaryPrice}${promoTagEn} and ${recurringPhraseShortEn}.${giftEn}${proofEn} ${closingCompactEn}`,
        `${firstSentenceEn}

${homeScopeEn}, first cleaning $${finalPrimaryPrice}, ${recurringPhraseShortEn}.${giftEn}${proofEn} ${closingCompactEn}`,
        `Hi ${nameDisplay}, Dany from Dany Clean Pro here. ${bedrooms}-bedroom home${inCityEn}: first cleaning $${finalPrimaryPrice}, ${recurringPhraseShortEn}. ${closingCompactEn}`
      ]);
      const portuguese3 = `${firstSentencePt}

${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt} e a manuten\xE7\xE3o ${freqPt} fica $${recurringAmount} por visita.${giftPt}${proofPt} ${closingPt}`;
      return { english: english3, portuguese: portuguese3, maxWords: wordLimit };
    }
    const freqLabelEn = input.frequency === "quinzenal" ? "every other week" : "weekly";
    const english2 = pick([
      `${firstSentenceEn}

${homeScopeEn}, your first cleaning${extrasFullClause2} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm your ${freqLabelEn} rate.${giftEn}${proofEn} ${closingFullEn}`,
      `${firstSentenceEn}

${homeScopeEn}, first cleaning${extrasCompactClause2} is $${finalPrimaryPrice}${promoTagEn}, and I will confirm the ${freqLabelEn} rate.${giftEn}${proofEn} ${closingCompactEn}`,
      `${firstSentenceEn}

${homeScopeEn}, first cleaning $${finalPrimaryPrice}, and I will confirm the recurring rate.${giftEn}${proofEn} ${closingCompactEn}`
    ]);
    const portuguese2 = `${firstSentencePt}

${homeScopePt}, sua primeira limpeza${extrasLinePt} fica $${finalPrimaryPrice}${promoTagPt}, e confirmo com voc\xEA o valor por visita ${freqPt}.${giftPt}${proofPt} ${closingPt}`;
    return { english: english2, portuguese: portuguese2, maxWords: wordLimit };
  }
  if (input.serviceType === "deep_clean") {
    const rangeMin = finalPrimaryPrice;
    const rangeMax = Math.max(
      rangeMin,
      computeDeepCleanRangeMax(rangeMin, deepCleanRangeMarginPercent)
    );
    const deepIntroEn = `Hi ${nameDisplay}, this is Dany from Dany Clean Pro. You requested a cleaning quote ${originEn}.`;
    const deepIntroPt = `${greetingPt} aqui \xE9 a Dany da Dany Clean Pro. Voc\xEA pediu um or\xE7amento de limpeza ${originPt}.`;
    const deepScopeEn = `For your ${bedrooms}-bedroom home, the first cleaning is usually $${rangeMin} to $${rangeMax}${promoTagEn}.`;
    const english2 = pick([
      `${deepIntroEn}

${deepScopeEn}${giftEn} Could you text me at least 3 photos, one of the kitchen, one of a bathroom and one of the living room? Send it just as it is, no need to tidy up. We've seen it all. It's only so we can give you an exact price. If you'd rather, I can stop by.`,
      `${deepIntroEn}

${deepScopeEn}${giftEn} Could you text me at least 3 photos (kitchen, bathroom and living room), just as it is? No need to tidy up, we've seen it all. It's only for an exact price. Or I can stop by.`,
      `${deepIntroEn}

${deepScopeEn}${giftEn} Could you send at least 3 photos of the kitchen, bathroom and living room, just as it is? It's only for an exact price. Or I can stop by.`
    ]);
    const portuguese2 = `${deepIntroPt}

Para sua casa de ${bedrooms} ${bedroomWordPt} geralmente fica de $${rangeMin} a $${rangeMax}${promoTagPt} na primeira limpeza.${giftPt} Pode me mandar pelo menos 3 fotos, da cozinha, de um banheiro e da sala? Manda do jeito que est\xE1, n\xE3o precisa arrumar. A gente j\xE1 viu de tudo. \xC9 s\xF3 para te passar o pre\xE7o exato. Se preferir, posso passar a\xED.`;
    return { english: english2, portuguese: portuguese2, maxWords: wordLimit };
  }
  if (input.serviceType === "move_in_out") {
    const extraAddons = formatExtrasEn(input, "move_in_out", true);
    const addonsEn = extraAddons ? `, ${extraAddons}` : "";
    const extraAddonsPt = formatExtrasPt(input, "move_in_out");
    const addonsPt = extraAddonsPt ? ` Al\xE9m de ${extraAddonsPt}.` : "";
    const english2 = pick([
      `${firstSentenceEn}

${homeScopeEn}, move-in and move-out cleaning is $${finalPrimaryPrice}${promoTagEn} (includes oven, fridge, cabinets, windows${addonsEn}).${giftEn}${proofEn} ${closingFullEn}`,
      `${firstSentenceEn}

${homeScopeEn}, move-in and move-out is $${finalPrimaryPrice}${promoTagEn} (oven, fridge, cabinets, windows included).${giftEn}${proofEn} ${closingMediumEn}`,
      `${firstSentenceEn}

${homeScopeEn}, move-in and move-out is $${finalPrimaryPrice} (oven, fridge, cabinets, windows).${giftEn}${proofEn} ${closingCompactEn}`,
      `Hi ${nameDisplay}, Dany from Dany Clean Pro here. ${bedrooms}-bedroom move-in or move-out cleaning${inCityEn} is $${finalPrimaryPrice} (oven, fridge, cabinets, windows). ${closingCompactEn}`
    ]);
    const portuguese2 = `${firstSentencePt}

${homeScopePt}, a limpeza move-in e move-out fica $${finalPrimaryPrice}${promoTagPt}, j\xE1 incluindo forno, geladeira, arm\xE1rios e janelas por dentro.${addonsPt}${proofPt} ${closingPt}`;
    return { english: english2, portuguese: portuguese2, maxWords: wordLimit };
  }
  const extrasFull = formatExtrasEn(input, "standard", false);
  const extrasCompact = formatExtrasEn(input, "standard", true);
  const extrasPt = formatExtrasPt(input, "standard");
  const extrasFullClause = extrasFull ? ` (including ${extrasFull})` : "";
  const extrasCompactClause = extrasCompact ? ` (incl. ${extrasCompact})` : "";
  const extrasPtClause = extrasPt ? ` (incluindo ${extrasPt})` : "";
  const english = pick([
    `${firstSentenceEn}

${homeScopeEn}, your cleaning total${extrasFullClause} is $${finalPrimaryPrice}${promoTagEn}.${giftEn}${proofEn} ${closingFullEn}`,
    `${firstSentenceEn}

${homeScopeEn}, your cleaning total${extrasCompactClause} is $${finalPrimaryPrice}${promoTagEn}.${giftEn}${proofEn} ${closingMediumEn}`,
    `${firstSentenceEn}

${homeScopeEn}, cleaning is $${finalPrimaryPrice}.${giftEn}${proofEn} ${closingCompactEn}`,
    `Hi ${nameDisplay}, Dany from Dany Clean Pro here. ${bedrooms}-bedroom cleaning${inCityEn} is $${finalPrimaryPrice}. ${closingCompactEn}`
  ]);
  const portuguese = `${firstSentencePt}

${homeScopePt}, sua limpeza${extrasPtClause} fica $${finalPrimaryPrice}${promoTagPt}.${giftPt}${proofPt} ${closingPt}`;
  return { english, portuguese, maxWords: wordLimit };
}

// src/utils/messengerFormLead.ts
function buildMessengerFormQuote(formText, config, receivedAt, fallbackName = "", overrides = { origin: "Facebook", adCode: "" }, calendarAvailability = null, now = /* @__PURE__ */ new Date()) {
  const { payload } = parseLeadLocally(formText);
  if (!payload.nome && fallbackName) payload.nome = fallbackName;
  const base = {
    ...INITIAL_LEAD_STATE,
    dayOption1: config.defaultDayOption1 || "Tuesday",
    dayOption2: config.defaultDayOption2 || "Thursday"
  };
  const { input: parsedInput, missing } = applyParsedPayloadToInput(base, payload, config);
  const input = { ...parsedInput, origin: "Facebook", ...overrides, leadCreatedAt: receivedAt };
  const calc = calculateQuote(input, config);
  const finalPrimaryPrice = calc.effectiveDefaultPrimaryPrice;
  const finalRecurringPrice = calc.isRecurring ? calc.recurringTablePrice : null;
  const { english, portuguese } = buildQuoteMessages(
    input,
    calc,
    finalPrimaryPrice,
    finalRecurringPrice,
    config.deepCleanRangeMarginPercent,
    config.servedCities,
    now,
    config.cityFixedDays,
    calendarAvailability
  );
  return {
    input,
    english,
    portuguese,
    finalPrimaryPrice,
    finalRecurringPrice,
    missingHouseSize: missing.has("selectedTierId")
  };
}

// src/utils/smsInbox.ts
var SMS_OPT_OUT_NOTICE = "Reply STOP to opt out.";
var OPT_OUT_NOTICE_RE = /\s*reply\s+stop\s+to\s+(opt\s*out|unsubscribe|stop)\.?\s*$/i;
function buildFirstSmsDraft(text, firstMessage) {
  const clean = text.trim();
  if (!firstMessage || OPT_OUT_NOTICE_RE.test(clean)) return clean;
  return `${clean}

${SMS_OPT_OUT_NOTICE}`;
}
function normalizeUsPhone(raw) {
  const trimmed = (raw ?? "").trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (trimmed.startsWith("+") && digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  return "";
}
var DAY_MS = 24 * 60 * 60 * 1e3;

// src/utils/testLead.ts
var TEST_LEAD_ID_PREFIX = "teste-";
function isTestPhone(raw) {
  if (typeof raw !== "string") return false;
  const digits = raw.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return ten.length === 10 && /^\d{3}55501\d{2}$/.test(ten);
}
function isTestLead(lead) {
  return lead.id.startsWith(TEST_LEAD_ID_PREFIX);
}

// src/utils/claudeMarkers.ts
function norm(value) {
  return (value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
var PERIOD_RX = /^claude (manha|tarde) (nao pode|pode|ate (\d+) casas?)\b/;
var ALLOW_RX = /\b(liberad[oa]|claude pode)\b/;
function parsePeriodMarker(summary) {
  const m = PERIOD_RX.exec(norm(summary));
  if (!m) return null;
  const period = m[1];
  if (m[2] === "nao pode") return { period, mode: "nao", max: null };
  if (m[2] === "pode") return { period, mode: "pode", max: null };
  const max = Math.max(1, Math.min(9, Number(m[3]) || 1));
  return { period, mode: "ate", max };
}
function isAllowMarkerTitle(summary) {
  return ALLOW_RX.test(norm(summary));
}
function isClaudeSoftMarker(summary) {
  return isAllowMarkerTitle(summary) || parsePeriodMarker(summary) !== null;
}
function periodOfTime(startTime) {
  const hh = Number((startTime || "").split(":")[0]);
  return Number.isFinite(hh) && hh < 12 ? "manha" : "tarde";
}

// src/utils/googleCalendarApi.ts
function getCalendarEventDateKey(event) {
  if (event.start?.date) {
    return event.start.date.slice(0, 10);
  }
  if (event.start?.dateTime) {
    const dt = new Date(event.start.dateTime);
    if (!Number.isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, "0");
      const d = String(dt.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
  }
  return "";
}
var CANDIDATE_SLOT_TIMES = [
  { startTime: "09:00", enTime: "9:00 AM", ptTime: "09:00" },
  { startTime: "13:00", enTime: "1:00 PM", ptTime: "13:00" },
  { startTime: "10:00", enTime: "10:00 AM", ptTime: "10:00" },
  { startTime: "14:00", enTime: "2:00 PM", ptTime: "14:00" }
];
function parseDateKeyLocal(dateKey) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}
function isSlotFreeOnDate(dateKey, startTime, durationHours, events) {
  const baseDate = parseDateKeyLocal(dateKey);
  if (!baseDate) return false;
  const [hh, mm] = startTime.split(":").map(Number);
  const slotStartMs = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    hh || 9,
    mm || 0,
    0,
    0
  ).getTime();
  const slotEndMs = slotStartMs + Math.max(1, durationHours) * 60 * 60 * 1e3;
  for (const evt of events) {
    if (evt.status === "cancelled") continue;
    if (isClaudeSoftMarker(evt.summary)) continue;
    if (evt.start?.date && !evt.start?.dateTime) {
      const startDateKey = evt.start.date.slice(0, 10);
      const endDateKey = evt.end?.date ? evt.end.date.slice(0, 10) : "";
      if (endDateKey && endDateKey > startDateKey) {
        if (dateKey >= startDateKey && dateKey < endDateKey) return false;
      } else if (dateKey === startDateKey) {
        return false;
      }
      continue;
    }
    if (evt.start?.dateTime) {
      const evtStartMs = Date.parse(evt.start.dateTime);
      if (!Number.isFinite(evtStartMs)) continue;
      const evtEndMs = evt.end?.dateTime ? Date.parse(evt.end.dateTime) : evtStartMs + 60 * 60 * 1e3;
      const safeEndMs = Number.isFinite(evtEndMs) ? evtEndMs : evtStartMs + 60 * 60 * 1e3;
      if (slotStartMs < safeEndMs && slotEndMs > evtStartMs) {
        return false;
      }
    }
  }
  return true;
}
function evaluateCalendarSlotAvailability(bridge, dateOptions, durationHours = 3, referenceDate = /* @__PURE__ */ new Date(), syncedDaysAhead = 45, slotAllowed) {
  if (!bridge || !bridge.connected) {
    return { verifiedAvailable: false, reason: "disconnected", verifiedSlots: [] };
  }
  if (bridge.error) {
    return { verifiedAvailable: false, reason: "error", verifiedSlots: [] };
  }
  if (bridge.isLoading) {
    return { verifiedAvailable: false, reason: "loading", verifiedSlots: [] };
  }
  if (!bridge.syncSucceeded) {
    return { verifiedAvailable: false, reason: "days_only", verifiedSlots: [] };
  }
  const refStart = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  ).getTime();
  const verifiedSlots = [];
  for (const dateOpt of dateOptions) {
    const dt = parseDateKeyLocal(dateOpt.dateKey);
    if (!dt) continue;
    const diffDays = Math.round((dt.getTime() - refStart) / (24 * 60 * 60 * 1e3));
    if (diffDays < 1 || diffDays >= syncedDaysAhead) continue;
    for (const candidate of CANDIDATE_SLOT_TIMES) {
      if (slotAllowed && !slotAllowed(dateOpt.dateKey, candidate.startTime)) continue;
      if (isSlotFreeOnDate(
        dateOpt.dateKey,
        candidate.startTime,
        durationHours,
        bridge.events || []
      )) {
        verifiedSlots.push({
          dateKey: dateOpt.dateKey,
          startTime: candidate.startTime,
          en: `${dateOpt.en} at ${candidate.enTime}`,
          pt: `${dateOpt.pt} \xE0s ${candidate.ptTime}`
        });
        break;
      }
    }
  }
  if (verifiedSlots.length === 0) {
    return {
      verifiedAvailable: false,
      reason: "no_free_slots",
      verifiedSlots: []
    };
  }
  return {
    verifiedAvailable: true,
    reason: "verified",
    verifiedSlots
  };
}

// src/data/zipCoordinates.ts
var ZIP_COORDS_RAW = `
06001|41.7905|-72.8653|Avon|CT
06002|41.8316|-72.7249|Bloomfield|CT
06006|41.8526|-72.6437|Windsor|CT
06010|41.6823|-72.9302|Bristol|CT
06011|41.6718|-72.9493|Bristol|CT
06013|41.7573|-72.9444|Burlington|CT
06016|41.9042|-72.5444|Broad Brook|CT
06018|42.0248|-73.3232|Canaan|CT
06019|41.8384|-72.8987|Canton|CT
06020|41.8539|-72.9028|Canton Center|CT
06021|41.9895|-73.0957|Colebrook|CT
06022|41.8513|-72.9283|Collinsville|CT
06023|41.6128|-72.719|East Berlin|CT
06024|42.0158|-73.2913|East Canaan|CT
06025|41.6889|-72.5345|East Glastonbury|CT
06026|41.9322|-72.7459|East Granby|CT
06027|42.0016|-72.9242|East Hartland|CT
06028|41.8592|-72.603|East Windsor Hill|CT
06029|41.9114|-72.4626|Ellington|CT
06030|41.7918|-72.7188|Farmington|CT
06031|41.9559|-73.3632|Falls Village|CT
06032|41.7284|-72.8415|Farmington|CT
06033|41.7073|-72.5727|Glastonbury|CT
06034|41.7918|-72.7188|Farmington|CT
06035|41.9602|-72.7994|Granby|CT
06037|41.6215|-72.7457|Berlin|CT
06039|41.9516|-73.4377|Lakeville|CT
06040|41.7777|-72.5244|Manchester|CT
06041|41.7759|-72.5215|Manchester|CT
06042|41.7966|-72.5292|Manchester|CT
06043|41.7689|-72.4396|Bolton|CT
06045|41.7759|-72.5215|Manchester|CT
06050|41.666|-72.7784|New Britain|CT
06051|41.6667|-72.7722|New Britain|CT
06052|41.6588|-72.7989|New Britain|CT
06053|41.6867|-72.7908|New Britain|CT
06057|41.8468|-73.0104|New Hartford|CT
06058|41.9854|-73.1992|Norfolk|CT
06059|41.8997|-72.8907|North Canton|CT
06060|42.0219|-72.8409|North Granby|CT
06061|41.8765|-72.967|Pine Meadow|CT
06062|41.6727|-72.8644|Plainville|CT
06063|41.9293|-72.914|Barkhamsted|CT
06064|41.9048|-72.6787|Poquonock|CT
06065|41.9686|-73.0145|Riverton|CT
06066|41.8501|-72.4649|Vernon Rockville|CT
06067|41.6583|-72.6632|Rocky Hill|CT
06068|42.0015|-73.4215|Salisbury|CT
06069|41.8714|-73.4578|Sharon|CT
06070|41.8759|-72.8012|Simsbury|CT
06071|41.9978|-72.4583|Somers|CT
06072|41.9765|-72.4906|Somersville|CT
06073|41.6571|-72.5722|South Glastonbury|CT
06074|41.8341|-72.5576|South Windsor|CT
06075|41.9848|-72.289|Stafford|CT
06076|41.9661|-72.2899|Stafford Springs|CT
06077|41.9916|-72.2577|Staffordville|CT
06078|41.99|-72.642|Suffield|CT
06079|42.032|-73.4038|Taconic|CT
06080|41.9818|-72.6506|Suffield|CT
06081|41.9077|-72.7678|Tariffville|CT
06082|41.989|-72.5652|Enfield|CT
06083|41.9762|-72.5918|Enfield|CT
06084|41.8696|-72.3718|Tolland|CT
06085|41.7477|-72.8874|Unionville|CT
06087|41.7576|-72.885|Unionville|CT
06088|41.9099|-72.6029|East Windsor|CT
06089|41.8372|-72.8253|Weatogue|CT
06090|41.9556|-72.862|West Granby|CT
06091|42.0076|-72.9707|West Hartland|CT
06092|41.8718|-72.8577|West Simsbury|CT
06093|42.0115|-72.7362|West Suffield|CT
06094|41.8963|-73.1463|Winchester Center|CT
06095|41.8561|-72.6639|Windsor|CT
06096|41.9261|-72.6458|Windsor Locks|CT
06098|41.9252|-73.0663|Winsted|CT
06101|41.7801|-72.6771|Hartford|CT
06102|41.7918|-72.7188|Hartford|CT
06103|41.7672|-72.676|Hartford|CT
06104|41.7918|-72.7188|Hartford|CT
06105|41.7691|-72.701|Hartford|CT
06106|41.7498|-72.6947|Hartford|CT
06107|41.7556|-72.7532|West Hartford|CT
06108|41.7803|-72.618|East Hartford|CT
06109|41.7013|-72.6763|Wethersfield|CT
06110|41.7326|-72.7337|West Hartford|CT
06111|41.686|-72.7296|Newington|CT
06112|41.7905|-72.6964|Hartford|CT
06114|41.7403|-72.6807|Hartford|CT
06115|41.7588|-72.6794|Hartford|CT
06117|41.79|-72.7457|West Hartford|CT
06118|41.7472|-72.6103|East Hartford|CT
06119|41.7628|-72.7268|West Hartford|CT
06120|41.786|-72.6758|Hartford|CT
06123|41.7637|-72.6851|Hartford|CT
06126|41.7637|-72.6851|Hartford|CT
06127|41.7918|-72.7188|West Hartford|CT
06128|41.7918|-72.7188|East Hartford|CT
06129|41.7918|-72.7188|Wethersfield|CT
06131|41.7918|-72.7188|Newington|CT
06132|41.7637|-72.6851|Hartford|CT
06133|41.7918|-72.7188|West Hartford|CT
06134|41.7637|-72.6851|Hartford|CT
06137|41.7918|-72.7188|West Hartford|CT
06138|41.7918|-72.7188|East Hartford|CT
06140|41.7918|-72.7188|Hartford|CT
06141|41.7918|-72.7188|Hartford|CT
06142|41.7918|-72.7188|Hartford|CT
06143|41.7918|-72.7188|Hartford|CT
06144|41.7918|-72.7188|Hartford|CT
06145|41.7918|-72.7188|Hartford|CT
06146|41.7918|-72.7188|Hartford|CT
06147|41.7918|-72.7188|Hartford|CT
06150|41.7918|-72.7188|Hartford|CT
06151|41.7918|-72.7188|Hartford|CT
06152|41.7637|-72.6851|Hartford|CT
06153|41.7918|-72.7188|Hartford|CT
06154|41.7715|-72.6867|Hartford|CT
06155|41.7693|-72.6865|Hartford|CT
06156|41.7679|-72.6907|Hartford|CT
06160|41.7665|-72.6933|Hartford|CT
06161|41.766|-72.6718|Hartford|CT
06167|41.7637|-72.6851|Hartford|CT
06176|41.7918|-72.7188|Hartford|CT
06180|41.7918|-72.7188|Hartford|CT
06183|41.7638|-72.673|Hartford|CT
06199|41.9274|-72.6804|Hartford|CT
06226|41.7149|-72.2134|Willimantic|CT
06230|41.8473|-72.0253|Abington|CT
06231|41.629|-72.3646|Amston|CT
06232|41.7332|-72.3767|Andover|CT
06233|41.8768|-71.8612|Ballouville|CT
06234|41.7807|-71.9541|Brooklyn|CT
06235|41.8026|-72.1372|Chaplin|CT
06237|41.6973|-72.3072|Columbia|CT
06238|41.7822|-72.3332|Coventry|CT
06239|41.7982|-71.8807|Danielson|CT
06241|41.854|-71.8683|Dayville|CT
06242|41.8771|-72.0895|Eastford|CT
06243|41.8452|-71.8026|East Killingly|CT
06244|41.9843|-71.981|East Woodstock|CT
06245|42.0198|-71.9417|Fabyan|CT
06246|41.9711|-71.8917|Grosvenor Dale|CT
06247|41.7671|-72.0662|Hampton|CT
06248|41.6842|-72.3986|Hebron|CT
06249|41.633|-72.244|Lebanon|CT
06250|41.7698|-72.2011|Mansfield Center|CT
06251|41.7993|-72.3065|Mansfield Depot|CT
06254|41.6161|-72.1425|North Franklin|CT
06255|41.9784|-71.8997|North Grosvenordale|CT
06256|41.7451|-72.1601|North Windham|CT
06258|41.889|-71.9682|Pomfret|CT
06259|41.8697|-71.982|Pomfret Center|CT
06260|41.9185|-71.8968|Putnam|CT
06262|42.0217|-71.9391|Quinebaug|CT
06263|41.8391|-71.9063|Rogers|CT
06264|41.6958|-72.087|Scotland|CT
06265|41.8554|-72.3015|South Willington|CT
06266|41.6677|-72.1681|South Windham|CT
06267|41.9439|-71.9453|South Woodstock|CT
06268|41.7997|-72.2478|Storrs Mansfield|CT
06269|41.808|-72.251|Storrs Mansfield|CT
06277|41.9803|-71.8376|Thompson|CT
06278|41.889|-72.1476|Ashford|CT
06279|41.8966|-72.2622|Willington|CT
06280|41.7027|-72.1526|Windham|CT
06281|41.9602|-72.004|Woodstock|CT
06282|41.9153|-72.0937|Woodstock Valley|CT
06320|41.3507|-72.1062|New London|CT
06330|41.6263|-72.0775|Baltic|CT
06331|41.6844|-72.001|Canterbury|CT
06332|41.7229|-71.9067|Central Village|CT
06333|41.3668|-72.233|East Lyme|CT
06334|41.5465|-72.1711|Bozrah|CT
06335|41.4285|-72.0672|Gales Ferry|CT
06336|41.5795|-72.1963|Gilman|CT
06338|41.4757|-71.9574|Mashantucket|CT
06339|41.4401|-71.9956|Ledyard|CT
06340|41.3572|-72.0579|Groton|CT
06349|41.3997|-72.0904|Groton|CT
06350|41.6445|-72.0677|Hanover|CT
06351|41.6052|-71.9808|Jewett City|CT
06353|41.479|-72.1512|Montville|CT
06354|41.721|-71.885|Moosup|CT
06355|41.3616|-71.9774|Mystic|CT
06357|41.3253|-72.2108|Niantic|CT
06359|41.4531|-71.8727|North Stonington|CT
06360|41.5371|-72.0849|Norwich|CT
06365|41.5224|-71.9934|Preston|CT
06370|41.4706|-72.1904|Oakdale|CT
06371|41.3347|-72.3086|Old Lyme|CT
06372|41.3882|-71.9495|Old Mystic|CT
06373|41.6937|-71.8084|Oneco|CT
06374|41.6775|-71.922|Plainfield|CT
06375|41.4032|-72.1172|Quaker Hill|CT
06376|41.2967|-72.2633|South Lyme|CT
06377|41.7156|-71.8196|Sterling|CT
06378|41.3664|-71.9155|Stonington|CT
06379|41.3735|-71.8478|Pawcatuck|CT
06380|41.5653|-72.0529|Taftville|CT
06382|41.4622|-72.1126|Uncasville|CT
06383|41.6016|-72.0404|Versailles|CT
06384|41.5831|-71.855|Voluntown|CT
06385|41.3469|-72.1458|Waterford|CT
06386|41.33|-72.13|Bureau Business Practice|CT
06387|41.7445|-71.9133|Wauregan|CT
06388|41.3441|-71.9765|West Mystic|CT
06389|41.5598|-72.1237|Yantic|CT
06401|41.3427|-73.0742|Ansonia|CT
06403|41.4369|-73.0597|Beacon Falls|CT
06404|41.3665|-73.2571|Botsford|CT
06405|41.28|-72.8106|Branford|CT
06408|41.3657|-72.9275|Cheshire|CT
06409|41.3474|-72.4173|Centerbrook|CT
06410|41.5055|-72.9081|Cheshire|CT
06411|41.499|-72.9007|Cheshire|CT
06412|41.4049|-72.4643|Chester|CT
06413|41.2912|-72.528|Clinton|CT
06414|41.5667|-72.5581|Cobalt|CT
06415|41.5662|-72.3441|Colchester|CT
06416|41.6105|-72.6663|Cromwell|CT
06417|41.3765|-72.4486|Deep River|CT
06418|41.3229|-73.08|Derby|CT
06419|41.3696|-72.5712|Killingworth|CT
06420|41.4966|-72.2725|Salem|CT
06422|41.465|-72.6875|Durham|CT
06423|41.4696|-72.4059|East Haddam|CT
06424|41.5761|-72.5093|East Hampton|CT
06426|41.3549|-72.3965|Essex|CT
06437|41.3154|-72.6968|Guilford|CT
06438|41.4627|-72.505|Haddam|CT
06439|41.4212|-72.4141|Hadlyme|CT
06440|41.4276|-73.3551|Hawleyville|CT
06441|41.4682|-72.5751|Higganum|CT
06442|41.3421|-72.4404|Ivoryton|CT
06443|41.309|-72.6153|Madison|CT
06444|41.5637|-72.9257|Marion|CT
06447|41.6412|-72.4609|Marlborough|CT
06450|41.5334|-72.7997|Meriden|CT
06451|41.5401|-72.8189|Meriden|CT
06454|41.54|-72.8|Meriden|CT
06455|41.5168|-72.7186|Middlefield|CT
06456|41.554|-72.5501|Middle Haddam|CT
06457|41.5569|-72.6652|Middletown|CT
06459|41.5565|-72.6582|Middletown|CT
06460|41.2175|-73.0549|Milford|CT
06461|41.2338|-73.0747|Milford|CT
06467|41.5659|-72.8918|Milldale|CT
06468|41.3312|-73.2243|Monroe|CT
06469|41.5078|-72.4419|Moodus|CT
06470|41.3931|-73.3167|Newtown|CT
06471|41.3323|-72.7809|North Branford|CT
06472|41.3962|-72.7809|Northford|CT
06473|41.3822|-72.8585|North Haven|CT
06474|41.5809|-72.4012|North Westchester|CT
06475|41.2913|-72.385|Old Saybrook|CT
06477|41.2815|-73.0287|Orange|CT
06478|41.4202|-73.1296|Oxford|CT
06479|41.5797|-72.899|Plantsville|CT
06480|41.5852|-72.6128|Portland|CT
06481|41.5341|-72.6997|Rockfall|CT
06482|41.4087|-73.2485|Sandy Hook|CT
06483|41.3862|-73.0817|Seymour|CT
06484|41.3047|-73.1294|Shelton|CT
06487|41.4709|-73.2515|South Britain|CT
06488|41.4767|-73.2241|Southbury|CT
06489|41.6052|-72.8727|Southington|CT
06491|41.3866|-73.1872|Stevenson|CT
06492|41.46|-72.8222|Wallingford|CT
06493|41.3657|-72.9275|Wallingford|CT
06494|41.3657|-72.9275|Wallingford|CT
06495|41.3885|-72.8795|Wallingford|CT
06497|41.19|-73.12|Stratford|CT
06498|41.2927|-72.4563|Westbrook|CT
06501|41.3082|-72.9282|New Haven|CT
06502|41.3082|-72.9282|New Haven|CT
06503|41.3082|-72.9282|New Haven|CT
06504|41.3657|-72.9275|New Haven|CT
06505|41.3082|-72.9282|New Haven|CT
06506|41.3082|-72.9282|New Haven|CT
06507|41.3082|-72.9282|New Haven|CT
06508|41.3082|-72.9282|New Haven|CT
06509|41.3082|-72.9282|New Haven|CT
06510|41.3087|-72.9271|New Haven|CT
06511|41.3184|-72.9318|New Haven|CT
06512|41.3082|-72.9282|East Haven|CT
06513|41.3072|-72.8654|New Haven|CT
06514|41.362|-72.9361|Hamden|CT
06515|41.3293|-72.9664|New Haven|CT
06516|41.2701|-72.9638|West Haven|CT
06517|41.3484|-72.9117|Hamden|CT
06518|41.4097|-72.911|Hamden|CT
06519|41.2963|-72.9373|New Haven|CT
06520|41.3082|-72.9282|New Haven|CT
06521|41.3082|-72.9282|New Haven|CT
06524|41.4262|-73.0007|Bethany|CT
06525|41.3082|-72.9282|Woodbridge|CT
06530|41.3082|-72.9282|New Haven|CT
06531|41.3082|-72.9282|New Haven|CT
06532|41.3082|-72.9282|New Haven|CT
06533|41.3082|-72.9282|New Haven|CT
06534|41.3082|-72.9282|New Haven|CT
06535|41.3082|-72.9282|New Haven|CT
06536|41.3082|-72.9282|New Haven|CT
06537|41.3657|-72.9275|New Haven|CT
06538|41.3657|-72.9275|New Haven|CT
06540|41.2996|-72.9188|New Haven|CT
06601|41.167|-73.2048|Bridgeport|CT
06602|41.1798|-73.189|Bridgeport|CT
06604|41.1796|-73.2019|Bridgeport|CT
06605|41.1668|-73.2163|Bridgeport|CT
06606|41.2091|-73.2086|Bridgeport|CT
06607|41.1784|-73.165|Bridgeport|CT
06608|41.1895|-73.1811|Bridgeport|CT
06610|41.2005|-73.1688|Bridgeport|CT
06611|41.2564|-73.2111|Trumbull|CT
06612|41.2523|-73.2871|Easton|CT
06614|41.216|-73.1304|Stratford|CT
06615|41.177|-73.1336|Stratford|CT
06650|41.18|-73.19|Bridgeport|CT
06673|41.167|-73.2048|Bridgeport|CT
06699|41.167|-73.2048|Bridgeport|CT
06701|41.5582|-73.0515|Waterbury|CT
06702|41.5566|-73.0385|Waterbury|CT
06703|41.5582|-73.0515|Waterbury|CT
06704|41.5754|-73.0318|Waterbury|CT
06705|41.5503|-72.9963|Waterbury|CT
06706|41.5363|-73.0306|Waterbury|CT
06708|41.5511|-73.0645|Waterbury|CT
06710|41.5675|-73.0468|Waterbury|CT
06712|41.5022|-72.9788|Prospect|CT
06716|41.597|-72.9828|Wolcott|CT
06720|41.5582|-73.0515|Waterbury|CT
06721|41.5582|-73.0515|Waterbury|CT
06722|41.5582|-73.0515|Waterbury|CT
06723|41.5582|-73.0515|Waterbury|CT
06724|41.5582|-73.0515|Waterbury|CT
06725|41.5582|-73.0515|Waterbury|CT
06726|41.5582|-73.0515|Waterbury|CT
06749|41.5582|-73.0515|Waterbury|CT
06750|41.7215|-73.252|Bantam|CT
06751|41.6387|-73.2091|Bethlehem|CT
06752|41.5287|-73.3609|Bridgewater|CT
06753|41.8281|-73.3323|Cornwall|CT
06754|41.8187|-73.371|Cornwall Bridge|CT
06755|41.6486|-73.4835|Gaylordsville|CT
06756|41.8335|-73.2429|Goshen|CT
06757|41.7316|-73.4583|Kent|CT
06758|41.6754|-73.242|Lakeside|CT
06759|41.7541|-73.2|Litchfield|CT
06762|41.5343|-73.1131|Middlebury|CT
06763|41.6881|-73.1765|Morris|CT
06770|41.492|-73.0493|Naugatuck|CT
06776|41.5817|-73.4128|New Milford|CT
06777|41.6903|-73.3103|New Preston Marble Dale|CT
06778|41.7077|-73.109|Northfield|CT
06779|41.5909|-73.0873|Oakville|CT
06781|41.6699|-72.9915|Pequabuck|CT
06782|41.6611|-73.0449|Plymouth|CT
06783|41.5509|-73.2993|Roxbury|CT
06784|41.5714|-73.4947|Sherman|CT
06785|41.6951|-73.469|South Kent|CT
06786|41.6762|-73.0092|Terryville|CT
06787|41.6786|-73.0886|Thomaston|CT
06790|41.8131|-73.1156|Torrington|CT
06791|41.7701|-73.0728|Harwinton|CT
06792|41.7549|-73.0582|Torrington|CT
06793|41.6296|-73.2884|Washington|CT
06794|41.6559|-73.3274|Washington Depot|CT
06795|41.6057|-73.1221|Watertown|CT
06796|41.8689|-73.3313|West Cornwall|CT
06798|41.5521|-73.2083|Woodbury|CT
06801|41.3813|-73.4008|Bethel|CT
06804|41.465|-73.398|Brookfield|CT
06807|41.053|-73.5935|Cos Cob|CT
06810|41.3917|-73.4532|Danbury|CT
06811|41.424|-73.4716|Danbury|CT
06812|41.473|-73.4978|New Fairfield|CT
06813|41.3948|-73.454|Danbury|CT
06814|41.3089|-73.3637|Danbury|CT
06816|41.3089|-73.3637|Danbury|CT
06817|41.3948|-73.454|Danbury|CT
06820|41.0768|-73.4853|Darien|CT
06824|41.1692|-73.2681|Fairfield|CT
06825|41.1928|-73.2402|Fairfield|CT
06828|41.169|-73.2334|Fairfield|CT
06829|41.2555|-73.4279|Georgetown|CT
06830|41.0427|-73.6262|Greenwich|CT
06831|41.0549|-73.6594|Greenwich|CT
06832|41.02|-73.62|Brm|CT
06836|41.0265|-73.6285|Greenwich|CT
06838|41.1238|-73.3195|Greens Farms|CT
06840|41.151|-73.4944|New Canaan|CT
06842|41.14|-73.49|New Canaan|CT
06850|41.1222|-73.4358|Norwalk|CT
06851|41.1323|-73.4058|Norwalk|CT
06852|41.3089|-73.3637|Norwalk|CT
06853|41.0702|-73.4397|Norwalk|CT
06854|41.0957|-73.4285|Norwalk|CT
06855|41.1014|-73.4011|Norwalk|CT
06856|41.1112|-73.4204|Norwalk|CT
06857|41.3089|-73.3637|Norwalk|CT
06858|41.1105|-73.4162|Norwalk|CT
06859|41.09|-73.42|Norwalk|CT
06860|41.3089|-73.3637|Norwalk|CT
06870|41.0354|-73.5673|Old Greenwich|CT
06875|41.3089|-73.3637|Redding Center|CT
06876|41.314|-73.3504|Redding Ridge|CT
06877|41.2977|-73.4973|Ridgefield|CT
06878|41.038|-73.5811|Riverside|CT
06879|41.2815|-73.4982|Ridgefield|CT
06880|41.1434|-73.3496|Westport|CT
06881|41.1415|-73.3579|Westport|CT
06883|41.2195|-73.3715|Weston|CT
06888|41.3089|-73.3637|Westport|CT
06889|41.141|-73.3469|Westport|CT
06890|41.1428|-73.2884|Southport|CT
06896|41.2711|-73.3863|Redding|CT
06897|41.2018|-73.4383|Wilton|CT
06901|41.0531|-73.539|Stamford|CT
06902|41.0602|-73.5445|Stamford|CT
06903|41.1352|-73.5684|Stamford|CT
06904|41.0534|-73.5387|Stamford|CT
06905|41.0888|-73.5435|Stamford|CT
06906|41.0692|-73.5236|Stamford|CT
06907|41.0942|-73.5203|Stamford|CT
06910|41.0391|-73.5591|Stamford|CT
06911|41.0534|-73.5387|Stamford|CT
06912|41.0534|-73.5387|Stamford|CT
06913|41.0534|-73.5387|Stamford|CT
06914|41.0534|-73.5387|Stamford|CT
06920|41.0534|-73.5387|Stamford|CT
06921|41.0499|-73.538|Stamford|CT
06922|41.0516|-73.5143|Stamford|CT
06925|41.09|-73.55|Stamford|CT
06926|41.0412|-73.5386|Stamford|CT
06927|41.0534|-73.5387|Stamford|CT
06928|41.09|-73.55|Stamford|CT
10034|40.8662|-73.9221|New York|NY
10040|40.8583|-73.9296|New York|NY
10453|40.852|-73.9129|Bronx|NY
10458|40.8633|-73.8895|Bronx|NY
10463|40.8798|-73.9067|Bronx|NY
10466|40.8904|-73.8503|Bronx|NY
10467|40.8737|-73.8712|Bronx|NY
10468|40.8662|-73.9003|Bronx|NY
10469|40.8702|-73.8495|Bronx|NY
10470|40.9|-73.8622|Bronx|NY
10471|40.9011|-73.9053|Bronx|NY
10475|40.8729|-73.8278|Bronx|NY
10501|41.2946|-73.7611|Amawalk|NY
10502|41.0113|-73.8413|Ardsley|NY
10503|41.0259|-73.8718|Ardsley On Hudson|NY
10504|41.136|-73.7009|Armonk|NY
10505|41.3421|-73.7454|Baldwin Place|NY
10506|41.1909|-73.6355|Bedford|NY
10507|41.2344|-73.6915|Bedford Hills|NY
10509|41.4097|-73.5992|Brewster|NY
10510|41.1444|-73.835|Briarcliff Manor|NY
10511|41.2583|-73.9412|Buchanan|NY
10512|41.4432|-73.6815|Carmel|NY
10514|41.1705|-73.7715|Chappaqua|NY
10516|41.4414|-73.9335|Cold Spring|NY
10517|41.3006|-73.8612|Crompond|NY
10518|41.2722|-73.602|Cross River|NY
10519|41.3477|-73.661|Croton Falls|NY
10520|41.218|-73.8924|Croton On Hudson|NY
10521|41.2343|-73.9262|Croton On Hudson|NY
10522|41.0118|-73.8665|Dobbs Ferry|NY
10523|41.0572|-73.8136|Elmsford|NY
10524|41.3621|-73.92|Garrison|NY
10526|41.3004|-73.6479|Goldens Bridge|NY
10527|41.3098|-73.753|Granite Springs|NY
10528|40.9719|-73.7181|Harrison|NY
10530|41.0197|-73.8074|Hartsdale|NY
10532|41.1073|-73.796|Hawthorne|NY
10533|41.0381|-73.8597|Irvington|NY
10535|41.3385|-73.7947|Jefferson Valley|NY
10536|41.2709|-73.6841|Katonah|NY
10537|41.3374|-73.8838|Lake Peekskill|NY
10538|40.9351|-73.7571|Larchmont|NY
10540|41.3334|-73.7243|Lincolndale|NY
10541|41.3717|-73.7508|Mahopac|NY
10542|41.3726|-73.7601|Mahopac Falls|NY
10543|40.9525|-73.735|Mamaroneck|NY
10545|41.119|-73.733|Maryknoll|NY
10546|41.2015|-73.7926|Millwood|NY
10547|41.3143|-73.8508|Mohegan Lake|NY
10548|41.2496|-73.9446|Montrose|NY
10549|41.205|-73.7299|Mount Kisco|NY
10550|40.9079|-73.838|Mount Vernon|NY
10551|40.9126|-73.8371|Mount Vernon|NY
10552|40.9231|-73.8299|Mount Vernon|NY
10553|40.9086|-73.8221|Mount Vernon|NY
10557|40.9|-73.82|Mount Vernon|NY
10558|40.9|-73.82|Bank Of New York|NY
10560|41.3414|-73.5929|North Salem|NY
10562|41.1673|-73.8538|Ossining|NY
10566|41.2892|-73.9184|Peekskill|NY
10567|41.284|-73.8931|Cortlandt Manor|NY
10570|41.135|-73.7845|Pleasantville|NY
10571|41.13|-73.79|Pleasantville|NY
10572|41.13|-73.79|Pleasantville|NY
10573|41.0222|-73.6798|Port Chester|NY
10576|41.2042|-73.5732|Pound Ridge|NY
10577|41.0384|-73.7156|Purchase|NY
10578|41.3259|-73.6551|Purdys|NY
10579|41.3728|-73.8502|Putnam Valley|NY
10580|40.9734|-73.6907|Rye|NY
10583|40.9927|-73.7995|Scarsdale|NY
10587|41.3287|-73.7423|Shenorock|NY
10588|41.3286|-73.8273|Shrub Oak|NY
10589|41.3346|-73.6951|Somers|NY
10590|41.2553|-73.5402|South Salem|NY
10591|41.0897|-73.844|Tarrytown|NY
10594|41.1182|-73.7733|Thornwood|NY
10595|41.0856|-73.7776|Valhalla|NY
10596|41.2548|-73.9587|Verplanck|NY
10597|41.3032|-73.6032|Waccabuc|NY
10598|41.2999|-73.7924|Yorktown Heights|NY
10601|41.033|-73.7652|White Plains|NY
10602|41.034|-73.7629|White Plains|NY
10603|41.0499|-73.7776|White Plains|NY
10604|41.0592|-73.7395|West Harrison|NY
10605|41.0141|-73.7552|White Plains|NY
10606|41.0247|-73.7781|White Plains|NY
10607|41.0398|-73.8117|White Plains|NY
10610|41.119|-73.733|White Plains|NY
10701|40.9461|-73.8669|Yonkers|NY
10702|40.9312|-73.8987|Yonkers|NY
10703|40.9518|-73.8852|Yonkers|NY
10704|40.9176|-73.8593|Yonkers|NY
10705|40.9177|-73.895|Yonkers|NY
10706|40.9878|-73.863|Hastings On Hudson|NY
10707|40.9569|-73.8198|Tuckahoe|NY
10708|40.9391|-73.8353|Bronxville|NY
10709|40.955|-73.8086|Eastchester|NY
10710|40.9656|-73.8434|Yonkers|NY
10801|40.9166|-73.7877|New Rochelle|NY
10802|40.9115|-73.7824|New Rochelle|NY
10803|40.9045|-73.8073|Pelham|NY
10804|40.9491|-73.7863|New Rochelle|NY
10805|40.9002|-73.781|New Rochelle|NY
10913|41.0626|-73.9629|Blauvelt|NY
10920|41.1487|-73.9413|Congers|NY
10922|41.3346|-73.9917|Fort Montgomery|NY
10927|41.1971|-73.969|Haverstraw|NY
10928|41.3582|-73.9746|Highland Falls|NY
10956|41.1472|-73.9962|New City|NY
10960|41.0914|-73.9252|Nyack|NY
10962|41.0442|-73.9609|Orangeburg|NY
10964|41.0103|-73.925|Palisades|NY
10968|41.0395|-73.9192|Piermont|NY
10976|41.0256|-73.9229|Sparkill|NY
10980|41.2292|-73.9962|Stony Point|NY
10983|41.0278|-73.9491|Tappan|NY
10986|41.2598|-73.9892|Tomkins Cove|NY
10989|41.1183|-73.943|Valley Cottage|NY
10993|41.209|-73.9821|West Haverstraw|NY
10994|41.0973|-73.9768|West Nyack|NY
10996|41.3945|-73.9737|West Point|NY
10997|41.3915|-73.956|West Point|NY
11542|40.865|-73.6277|Glen Cove|NY
11560|40.8817|-73.5927|Locust Valley|NY
11709|40.9074|-73.5601|Bayville|NY
11724|40.8601|-73.4423|Cold Spring Harbor|NY
11743|40.8676|-73.4102|Huntington|NY
11765|40.8857|-73.5526|Mill Neck|NY
11771|40.866|-73.5272|Oyster Bay|NY
12508|41.5097|-73.9634|Beacon|NY
12511|41.5462|-73.9596|Castle Point|NY
12512|41.5528|-73.9682|Chelsea|NY
12524|41.5404|-73.8979|Fishkill|NY
12527|41.5202|-73.9333|Glenham|NY
12531|41.5325|-73.6628|Holmes|NY
12533|41.5603|-73.7939|Hopewell Junction|NY
12537|41.5824|-73.9363|Hughsonville|NY
12563|41.4888|-73.5815|Patterson|NY
12564|41.5749|-73.5948|Pawling|NY
12582|41.5512|-73.7255|Stormville|NY
12590|41.595|-73.8876|Wappingers Falls|NY
`;

// src/utils/smartSchedule.ts
var SMART_SCHEDULE_MAX_RADIUS_MILES = 10;
var SMART_SCHEDULE_CLOSE_RADIUS_MILES = 5;
var SMART_SCHEDULE_MAX_JOBS_PER_DAY = 3;
var SMART_SCHEDULE_HORIZON_DAYS = 28;
var SMART_SCHEDULE_MAX_NEAR_RESULTS = 5;
function normalizeText(value) {
  return (value || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
var zipIndex = null;
var cityIndex = null;
var cityNamesLongestFirst = [];
function ensureIndexes() {
  if (zipIndex && cityIndex) return;
  zipIndex = /* @__PURE__ */ new Map();
  const cityAcc = /* @__PURE__ */ new Map();
  for (const line of ZIP_COORDS_RAW.split("\n")) {
    const parts = line.trim().split("|");
    if (parts.length !== 5) continue;
    const [zip, latRaw, lngRaw, city, state] = parts;
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    zipIndex.set(zip, { lat, lng, city, state });
    const key = normalizeText(city);
    const isCt = state === "CT";
    const prev = cityAcc.get(key);
    if (!prev || isCt && !prev.isCt) {
      cityAcc.set(key, { latSum: lat, lngSum: lng, n: 1, city, isCt });
    } else if (prev.isCt === isCt) {
      prev.latSum += lat;
      prev.lngSum += lng;
      prev.n += 1;
    }
  }
  cityIndex = /* @__PURE__ */ new Map();
  for (const [key, acc] of cityAcc) {
    cityIndex.set(key, {
      lat: acc.latSum / acc.n,
      lng: acc.lngSum / acc.n,
      city: acc.city,
      source: "city"
    });
  }
  cityNamesLongestFirst = Array.from(cityIndex.keys()).sort(
    (a, b) => b.length - a.length
  );
}
function pointFromZip(zip) {
  ensureIndexes();
  const row = zipIndex.get(zip);
  if (!row) return null;
  const officialCity = inferConnecticutCityFromZip(zip) || row.city;
  return { lat: row.lat, lng: row.lng, city: officialCity, source: "zip" };
}
function pointFromCityName(raw) {
  ensureIndexes();
  const key = normalizeText(raw);
  if (!key) return null;
  return cityIndex.get(key) ?? null;
}
var locationCache = /* @__PURE__ */ new Map();
function resolveLocationText(text) {
  const raw = (text || "").trim();
  if (!raw) return null;
  if (locationCache.has(raw)) return locationCache.get(raw);
  let result = null;
  const zips = raw.match(/\b\d{5}\b/g) || [];
  for (let i = zips.length - 1; i >= 0 && !result; i -= 1) {
    result = pointFromZip(zips[i]);
  }
  if (!result) {
    for (const part of raw.split(",")) {
      const cleaned = part.replace(/\b(ct|ny|usa|us|eua)\b/gi, "").trim();
      result = pointFromCityName(cleaned);
      if (result) break;
    }
  }
  if (!result) {
    ensureIndexes();
    const haystack = ` ${normalizeText(raw)} `;
    for (const name of cityNamesLongestFirst) {
      if (name.length < 4) continue;
      if (haystack.includes(` ${name} `)) {
        result = cityIndex.get(name) ?? null;
        break;
      }
    }
  }
  locationCache.set(raw, result);
  return result;
}
function resolveLeadLocation(input) {
  const zipDigits = (input.zipCode || "").replace(/\D/g, "").slice(0, 5);
  if (zipDigits.length === 5) {
    const byZip = pointFromZip(zipDigits);
    if (byZip) return byZip;
  }
  const byCity = pointFromCityName((input.city || "").split(",")[0] || "");
  if (byCity) return byCity;
  return resolveLocationText(
    [input.streetAddress, input.city, input.zipCode].filter(Boolean).join(", ")
  );
}
function distanceMiles(a, b) {
  const R = 3958.8;
  const toRad = (deg) => deg * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
var DAY_OFF_PATTERN = /\b(folga|off|day off|ferias|vacation|bloquead[oa]|blocked|feriado|holiday|nao agendar|indisponivel)\b/;
var ALLOW_DAY_PATTERN = /\b(liberad[oa]|claude pode)\b/;
function isDayOffEvent(evt) {
  return DAY_OFF_PATTERN.test(normalizeText(evt.summary || ""));
}
function toDateKey2(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function buildSmartScheduleSuggestions(params) {
  const referenceDate = params.referenceDate ?? /* @__PURE__ */ new Date();
  const leadPlace = resolveLeadLocation({
    zipCode: params.leadZip,
    city: params.leadCity,
    streetAddress: params.leadStreetAddress
  });
  const standard = resolveDateOptionsForCity(
    params.leadCity,
    params.cityFixedDays,
    params.defaultDay1,
    params.defaultDay2,
    referenceDate
  );
  const fixedDayIndex = standard.isFixedCityDay ? getWeekdayChoice(standard.fixedWeekday).dayIndex : null;
  const byDay = /* @__PURE__ */ new Map();
  const allowedKeys = /* @__PURE__ */ new Set();
  for (const evt of params.events) {
    const key = getCalendarEventDateKey(evt);
    if (!key) continue;
    if (ALLOW_DAY_PATTERN.test(normalizeText(evt.summary || ""))) {
      allowedKeys.add(key);
      continue;
    }
    if (isClaudeSoftMarker(evt.summary)) continue;
    const list = byDay.get(key);
    if (list) list.push(evt);
    else byDay.set(key, [evt]);
  }
  for (const key of params.ownerAllowedKeys ?? []) allowedKeys.add(key);
  const ownerBlocked = params.ownerBlockedKeys ?? /* @__PURE__ */ new Set();
  const dayInfo = (key) => {
    const list = byDay.get(key) || [];
    const dayOff = list.some(isDayOffEvent) || ownerBlocked.has(key);
    const timed = list.filter((e) => Boolean(e.start?.dateTime));
    return {
      list,
      dayOff,
      // Dia liberado por Wagner/Dani: o limite de casas vem dos recados.
      full: !allowedKeys.has(key) && timed.length >= SMART_SCHEDULE_MAX_JOBS_PER_DAY
    };
  };
  const near = [];
  const nearKeys = /* @__PURE__ */ new Set();
  let unlocatedEventsCount = 0;
  const start = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  for (let offset = 1; offset <= SMART_SCHEDULE_HORIZON_DAYS; offset += 1) {
    const date = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + offset
    );
    if (isUsHoliday(date)) continue;
    if (fixedDayIndex !== null && date.getDay() !== fixedDayIndex) continue;
    const key = toDateKey2(date);
    const info = dayInfo(key);
    if (info.list.length === 0) continue;
    let best = null;
    for (const evt of info.list) {
      if (isDayOffEvent(evt)) continue;
      const place = resolveLocationText(evt.location) ?? (evt.location ? null : resolveLocationText(evt.summary));
      if (!place) {
        if (evt.start?.dateTime) unlocatedEventsCount += 1;
        continue;
      }
      if (!leadPlace) continue;
      const miles = distanceMiles(leadPlace, place);
      const sameCity = normalizeText(place.city) === normalizeText(leadPlace.city) && (place.source === "city" || leadPlace.source === "city");
      if (!best || miles < best.miles) {
        best = {
          miles,
          city: place.city,
          sameCity,
          address: (evt.location || "").trim() || place.city
        };
      }
    }
    if (!leadPlace || !best || info.dayOff || info.full) continue;
    if (best.miles > SMART_SCHEDULE_MAX_RADIUS_MILES) continue;
    near.push({
      dateKey: key,
      date,
      pt: formatDateOptionPt(date),
      en: formatDateOptionEn(date),
      distanceMiles: Math.round(best.miles * 10) / 10,
      nearCity: best.city,
      nearAddress: best.address,
      sameCity: best.sameCity,
      eventsCount: info.list.length,
      tier: best.miles <= SMART_SCHEDULE_CLOSE_RADIUS_MILES ? "muito-perto" : "perto"
    });
    nearKeys.add(key);
  }
  near.sort((a, b) => {
    const diff = (a.distanceMiles ?? 0) - (b.distanceMiles ?? 0);
    if (Math.abs(diff) >= 1) return diff;
    return a.dateKey.localeCompare(b.dateKey);
  });
  const topNear = near.slice(0, SMART_SCHEDULE_MAX_NEAR_RESULTS);
  const others = [];
  const startKey = toDateKey2(start);
  for (const key of Array.from(allowedKeys).sort()) {
    if (key <= startKey || nearKeys.has(key)) continue;
    const info = dayInfo(key);
    if (info.dayOff) continue;
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    others.push({
      dateKey: key,
      date,
      pt: formatDateOptionPt(date),
      en: formatDateOptionEn(date),
      distanceMiles: null,
      nearCity: null,
      nearAddress: null,
      sameCity: false,
      eventsCount: info.list.length,
      tier: "sem-vizinho",
      allowedByOwner: true
    });
  }
  for (const opt of standard.dates) {
    if (nearKeys.has(opt.dateKey)) continue;
    if (others.some((o) => o.dateKey === opt.dateKey)) continue;
    const info = dayInfo(opt.dateKey);
    if (info.dayOff) continue;
    others.push({
      dateKey: opt.dateKey,
      date: opt.date,
      pt: opt.pt,
      en: opt.en,
      distanceMiles: null,
      nearCity: null,
      nearAddress: null,
      sameCity: false,
      eventsCount: info.list.length,
      tier: "sem-vizinho"
    });
  }
  return {
    status: leadPlace ? "ok" : "lead-sem-local",
    leadPlace,
    near: topNear,
    others,
    unlocatedEventsCount,
    fixedWeekdayPt: standard.fixedWeekdayPt
  };
}

// src/utils/claudeOrders.ts
var CLAUDE_BLOCK_TITLE = "Bloqueado - Claude n\xE3o agenda";
var PERIODS = ["manha", "tarde"];
function getDayControls(events) {
  const map = /* @__PURE__ */ new Map();
  const get = (key) => {
    let d = map.get(key);
    if (!d) {
      d = { manha: null, tarde: null, manual: false };
      map.set(key, d);
    }
    return d;
  };
  const periodRules = [];
  for (const evt of events) {
    if (evt.status === "cancelled") continue;
    const key = getCalendarEventDateKey(evt);
    if (!key) continue;
    const title = (evt.summary || "").trim();
    const marker = parsePeriodMarker(title);
    if (marker) {
      periodRules.push([
        key,
        marker.period,
        { mode: marker.mode, max: marker.max, eventId: evt.id, source: "periodo" }
      ]);
    } else if (isDayOffEvent(evt)) {
      const d = get(key);
      if (title === CLAUDE_BLOCK_TITLE) {
        const rule = { mode: "nao", max: null, eventId: evt.id, source: "dia" };
        d.manha = d.manha ?? rule;
        d.tarde = d.tarde ?? rule;
      } else {
        d.manual = true;
      }
    } else if (isAllowMarkerTitle(title)) {
      const d = get(key);
      const rule = { mode: "pode", max: null, eventId: evt.id, source: "dia" };
      d.manha = d.manha ?? rule;
      d.tarde = d.tarde ?? rule;
    }
  }
  for (const [key, period, rule] of periodRules) get(key)[period] = rule;
  for (const d of map.values()) {
    if (d.manual) {
      d.manha = { mode: "nao", max: null, eventId: null, source: "manual" };
      d.tarde = { mode: "nao", max: null, eventId: null, source: "manual" };
    }
  }
  return map;
}
function countJobsInPeriod(events, dateKey, period) {
  let n = 0;
  for (const evt of events) {
    if (evt.status === "cancelled" || !evt.start?.dateTime) continue;
    if (isClaudeSoftMarker(evt.summary) || isDayOffEvent(evt)) continue;
    if (getCalendarEventDateKey(evt) !== dateKey) continue;
    const d = new Date(evt.start.dateTime);
    if (Number.isNaN(d.getTime())) continue;
    const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    if (periodOfTime(hhmm) === period) n += 1;
  }
  return n;
}
function isPeriodOpen(controls, events, dateKey, period) {
  const rule = controls.get(dateKey)?.[period];
  if (!rule) return null;
  if (rule.mode === "nao") return false;
  if (rule.mode === "pode") return true;
  return countJobsInPeriod(events, dateKey, period) < (rule.max ?? 1);
}
function buildSlotFilter(controls, events) {
  return (dateKey, startTime) => isPeriodOpen(controls, events, dateKey, periodOfTime(startTime)) !== false;
}
function getOwnerDaySets(controls, events) {
  const blocked = /* @__PURE__ */ new Set();
  const allowed = /* @__PURE__ */ new Set();
  for (const key of controls.keys()) {
    const states = PERIODS.map((p) => isPeriodOpen(controls, events, key, p));
    if (states.every((s) => s === false)) blocked.add(key);
    else if (states.some((s) => s === true)) allowed.add(key);
  }
  return { blocked, allowed };
}

// src/utils/scheduleProposal.ts
function buildFallbackDates(city, cityFixedDays, day1, day2, referenceDate = /* @__PURE__ */ new Date()) {
  const out = [];
  for (let week = 0; week < 4; week += 1) {
    const ref = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() + week * 7
    );
    for (const opt of resolveDateOptionsForCity(city, cityFixedDays, day1, day2, ref).dates) {
      if (!out.some((o) => o.dateKey === opt.dateKey)) out.push(opt);
    }
  }
  return out.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}
function pickProposalDates(smart, fallback, blockedKeys = /* @__PURE__ */ new Set()) {
  const toOpt = (n) => ({
    dateKey: n.dateKey,
    date: n.date,
    en: n.en,
    pt: n.pt
  });
  const near = smart?.status === "ok" ? smart.near : [];
  const allowed = (smart?.others ?? []).filter((o) => o.allowedByOwner);
  const candidates = [
    ...near.map(toOpt),
    ...allowed.map(toOpt),
    ...fallback
  ];
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= 2) break;
    if (blockedKeys.has(c.dateKey)) continue;
    if (picked.some((p) => p.dateKey === c.dateKey)) continue;
    picked.push(c);
  }
  if (picked.length === 0) return fallback.slice(0, 2);
  return picked.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

// src/utils/leadAvailability.ts
function computeLeadAvailability(lead, bridge, config, now = /* @__PURE__ */ new Date()) {
  if (!bridge?.connected) return null;
  try {
    const events = bridge.events || [];
    const controls = getDayControls(events);
    const owner = getOwnerDaySets(controls, events);
    const filter = buildSlotFilter(controls, events);
    const day1 = lead.dayOption1 || config.defaultDayOption1;
    const day2 = lead.dayOption2 || config.defaultDayOption2;
    const smart = buildSmartScheduleSuggestions({
      leadCity: lead.city || "",
      leadZip: lead.zipCode || "",
      leadStreetAddress: lead.streetAddress || "",
      events,
      cityFixedDays: config.cityFixedDays,
      defaultDay1: day1,
      defaultDay2: day2,
      referenceDate: now,
      ownerBlockedKeys: owner.blocked,
      ownerAllowedKeys: owner.allowed
    });
    const fallback = buildFallbackDates(lead.city || "", config.cityFixedDays, day1, day2, now);
    const dates = pickProposalDates(smart, fallback, owner.blocked);
    const hours = lead.serviceType === "deep_clean" || lead.serviceType === "move_in_out" ? 4 : 3;
    return evaluateCalendarSlotAvailability(bridge, dates, hours, now, 45, filter);
  } catch {
    return null;
  }
}

// src/utils/newLeadOffers.ts
var MAX_AGE_MS = 48 * 60 * 6e4;
var NO_PRICE_WARNING = "SEM PRE\xC7O: o formul\xE1rio n\xE3o trouxe quartos/banheiros; a mensagem pergunta. Mande o pre\xE7o quando ela responder";
function firstParagraph(text) {
  return (text.split(/\n\s*\n/)[0] || "").trim();
}
function lastQuestion(text, re) {
  const found = text.match(re);
  return found ? found[found.length - 1].trim() : "";
}
function buildNoPriceTexts(english, portuguese) {
  const helloEn = firstParagraph(english);
  const helloPt = firstParagraph(portuguese);
  const daysEn = lastQuestion(english, /(?:Would you prefer|Which day)[^?$]*\?/g);
  const daysPt = lastQuestion(portuguese, /(?:Qual dia|Você prefere)[^?$]*\?/g);
  const en = [
    helloEn,
    ["To give you the exact price, how many bedrooms and bathrooms does your home have?", daysEn].filter(Boolean).join(" ")
  ].filter(Boolean).join("\n\n");
  const pt = [
    helloPt,
    ["Para te passar o pre\xE7o certo, quantos quartos e banheiros tem a sua casa?", daysPt].filter(Boolean).join(" ")
  ].filter(Boolean).join("\n\n");
  return { en, pt };
}
function originFor(lead) {
  if (lead.origin !== "site") return "Facebook";
  if (lead.originLabel === "Thumbtack") return "Thumbtack";
  if (lead.originLabel === "Liga\xE7\xE3o") return "Liga\xE7\xE3o";
  return "Site";
}
function buildNewLeadOffers(leads, marks, config, now = Date.now(), calendar = null) {
  const out = [];
  for (const lead of leads) {
    if (isTestLead(lead) || marks[lead.id]?.mark === "dispensado") continue;
    const created = Date.parse(lead.createdAt);
    if (!Number.isFinite(created) || now - created > MAX_AGE_MS) continue;
    const rawPhone = normalizeUsPhone(lead.phone || "");
    if (rawPhone && isTestPhone(rawPhone)) continue;
    const phone = rawPhone;
    const email = /^[^\s@<>"]+@[^\s@<>"]+\.[A-Za-z]{2,}$/.test((lead.email || "").trim()) ? lead.email.trim().toLowerCase() : "";
    if (!phone && !email) continue;
    try {
      const overrides = {
        origin: originFor(lead),
        adCode: lead.origin === "site" ? "" : extractAdCode(lead.adName),
        streetAddress: buildStreetAddress(lead)
      };
      const formText = buildLeadTextForParser(lead);
      const draft = buildMessengerFormQuote(formText, config, lead.createdAt, lead.name, overrides, null, new Date(now));
      const availability = computeLeadAvailability(draft.input, calendar, config, new Date(now));
      const quote = availability ? buildMessengerFormQuote(formText, config, lead.createdAt, lead.name, overrides, availability, new Date(now)) : draft;
      if (!quote.english.trim()) continue;
      const priceOk = Number.isFinite(quote.finalPrimaryPrice) && quote.finalPrimaryPrice > 0;
      const noPrice = quote.missingHouseSize || !priceOk;
      const texts = noPrice ? buildNoPriceTexts(quote.english, quote.portuguese) : { en: quote.english, pt: quote.portuguese };
      if (!texts.en.trim() || noPrice && /\$\s*\d/.test(texts.en)) continue;
      out.push({
        leadId: lead.id,
        phone,
        email,
        leadName: lead.name || quote.input.clientName || "",
        createdAt: lead.createdAt,
        // Sem telefone: o texto vai só por e-mail (o servidor tira o STOP no e-mail).
        textEn: buildFirstSmsDraft(texts.en, true),
        textPt: texts.pt,
        warning: noPrice ? NO_PRICE_WARNING : "",
        noPrice,
        source: [
          lead.originLabel || originFor(lead),
          lead.formName ? `formul\xE1rio "${lead.formName}"` : "",
          lead.adName ? `an\xFAncio "${lead.adName}"` : ""
        ].filter(Boolean).join(" \xB7 ").slice(0, 160)
      });
    } catch {
    }
  }
  return out;
}

// server/firstQuote/entry.ts
var FIRST_QUOTE_BUNDLE_VERSION = 1;
function inConnecticutTime(fn) {
  const before = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    return fn();
  } finally {
    if (before === void 0) delete process.env.TZ;
    else process.env.TZ = before;
  }
}
function upgradeServerConfig(raw) {
  return upgradePricingConfig(raw);
}
function buildServerFirstOffers(input) {
  const config = upgradePricingConfig(input.config);
  if (!config) return { offers: [], problem: "configura\xE7\xF5es da calculadora ainda n\xE3o chegaram ao servidor" };
  setServerPromotions(input.promotions);
  const bridge = input.calendarEvents ? { connected: true, syncSucceeded: true, isLoading: false, error: null, events: input.calendarEvents } : null;
  const offers = inConnecticutTime(() => buildNewLeadOffers(input.leads, {}, config, input.now, bridge));
  return { offers, problem: "" };
}
export {
  FIRST_QUOTE_BUNDLE_VERSION,
  buildServerFirstOffers,
  upgradeServerConfig
};
