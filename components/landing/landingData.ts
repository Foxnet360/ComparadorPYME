import {
  BarChart3,
  BookOpen,
  Briefcase,
  Building,
  Building2,
  Car,
  CheckCircle,
  FileCheck,
  FileText,
  Globe,
  Scale,
  Shield,
  ShieldCheck,
  Stethoscope,
  TrendingUp,
  Truck,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export interface DomainCardInfo {
  id: string;
  title: string;
  subtitle: string;
  norm: string;
  icon: LucideIcon;
  badgeColor: string;
  desc: string;
  highlights: string[];
  sampleCoverage: string;
  sampleDeductible: string;
}

export interface CapabilityItem {
  icon: LucideIcon;
  title: string;
  description: string;
}

export interface HowItWorksStep {
  step: string;
  icon: LucideIcon;
  title: string;
  description: string;
}

export interface TestimonialItem {
  text: string;
  author: string;
  role: string;
  rating: number;
}

export const DOMAINS_INFO: DomainCardInfo[] = [
  {
    id: 'copropiedades',
    title: 'Copropiedades',
    subtitle: 'Edificios, Conjuntos & Ley 675',
    norm: 'Ley 675 de 2001 (Art. 15) & Ley 1796',
    icon: Building,
    badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
    desc: 'Auditoría integral para asambleas y administradores: amparos obligatorios de bienes comunes, reconstrucción a nuevo y RCE de copropiedad.',
    highlights: [
      'Verificación de amparo obligatorio de áreas comunes',
      'Cálculo de valores asegurados vs. coeficiente de copropiedad',
      'Validación de cláusulas de reconstrucción y terremoto',
    ],
    sampleCoverage: 'Bienes Comunes y Privados al 100%',
    sampleDeductible: 'Terremoto 2% Valor Asegurado, Mín. 10 SMMLV',
  },
  {
    id: 'cumplimiento',
    title: 'Cumplimiento & Seriedad',
    subtitle: 'Garantías Estatales & Privadas',
    norm: 'Ley 80 de 1993 / Decreto 1082 de 2015',
    icon: Scale,
    badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
    desc: 'Blindaje jurídico en licitaciones públicas y privadas: buen manejo de anticipo, cumplimiento, salarios y estabilidad de obra.',
    highlights: [
      'Checklist automático para pliegos de contratación estatal (SECOP)',
      'Análisis de suficiencia de vigencias y porcentajes de garantía',
      'Detección de exclusiones absolutas en cláusulas particulares',
    ],
    sampleCoverage: 'Buen Manejo del Anticipo (100%)',
    sampleDeductible: 'Sin deducible contractual',
  },
  {
    id: 'pyme',
    title: 'Pyme & Comercial',
    subtitle: 'Multirriesgo Empresarial',
    norm: 'Código de Comercio - Libro IV / Estatuto Orgánico',
    icon: Building2,
    badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
    desc: 'Homologación canónica de 14 categorías comerciales (incendio, lucro cesante, sustracción, RCE y equipo electrónico) en una sola matriz.',
    highlights: [
      'Matriz canónica homologada entre cotizaciones dispares',
      'Detección de coberturas fantasma (sin clausulado vigente)',
      'Evaluación de sublímites ocultos y garantías exigidas',
    ],
    sampleCoverage: 'Lucro Cesante Forma Inglesa (12 meses)',
    sampleDeductible: '10% de la Pérdida, Mín. 3 SMMLV',
  },
  {
    id: 'salud',
    title: 'Salud & Prepagada',
    subtitle: 'Planes Voluntarios & Colectivos',
    norm: 'Resolución 244 de 2019 / Decreto 780',
    icon: Stethoscope,
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    desc: 'Comparativa de beneficios en salud, preexistencias, periodos de carencia, topes ambulatorios y cuadro médico hospitalario.',
    highlights: [
      'Matriz de preexistencias declaradas y tiempos de espera',
      'Comparativa transparente de copagos y bonos de atención',
      'Verificación de cobertura internacional y repatriación',
    ],
    sampleCoverage: 'Hospitalización y Cirugía Ilimitada',
    sampleDeductible: 'Copago fijo por consulta médica',
  },
  {
    id: 'transporte',
    title: 'Transporte de Carga',
    subtitle: 'Terrestre, Marítimo & Aéreo',
    norm: 'Incoterms 2020 / Institute Cargo Clauses',
    icon: Truck,
    badgeColor: 'bg-orange-100 text-orange-800 border-orange-200',
    desc: 'Evaluación de trayectos, cláusulas inglesas ICC (A, B, C), concordancia con Incoterms y trasbordos multimodales.',
    highlights: [
      'Validación de concordancia con Incoterm contractual (CIF, CIP, FOB)',
      'Alertas por falta de entrega y avería gruesa',
      'Deducibles de piratería terrestre y robo de mercancía',
    ],
    sampleCoverage: 'Todo Riesgo ICC (A) Internacional',
    sampleDeductible: '15% del Embarque en Hurto Calificado',
  },
  {
    id: 'autos',
    title: 'Autos & Flotas',
    subtitle: 'Vehículos Comerciales & Particulares',
    norm: 'Circular Básica Jurídica Superfinanciera',
    icon: Car,
    badgeColor: 'bg-rose-100 text-rose-800 border-rose-200',
    desc: 'Comparación masiva de flotas y vehículos individuales: RCE extracontractual, pérdida total/parcial, amparo patrimonial y asistencias.',
    highlights: [
      'Comparativa visual de deducibles en salarios mínimos y porcentajes',
      'Análisis de coberturas de asistencia jurídica y grúa nacional',
      'Evaluación de amparo patrimonial sin deducible',
    ],
    sampleCoverage: 'RCE Daños y Lesiones hasta $4.000 Millones',
    sampleDeductible: 'Pérdida Parcial Daños: 10%, Mín. 1 SMMLV',
  },
  {
    id: 'vida',
    title: 'Vida Grupo & Personas',
    subtitle: 'Pólizas Colectivas & Beneficios',
    norm: 'Estatuto Orgánico del Sistema Financiero',
    icon: Users,
    badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    desc: 'Protección colectiva para empresas: muerte por cualquier causa, invalidez, desmembración y anticipo de enfermedades graves.',
    highlights: [
      'Verificación de amparos adicionales (gastos de sepelio, canasta familiar)',
      'Análisis de valores asegurados por categorías de empleados',
      'Cálculo de prima promedio mensual y anual por asegurado',
    ],
    sampleCoverage: 'Vida Básica + ITP (Invalidez Total y Permanente)',
    sampleDeductible: 'Sin deducible',
  },
  {
    id: 'hogar',
    title: 'Hogar & Habitacional',
    subtitle: 'Vivienda, Contenidos & RCE',
    norm: 'Circular Básica Jurídica / Ley 1796',
    icon: Shield,
    badgeColor: 'bg-teal-100 text-teal-800 border-teal-200',
    desc: 'Auditoría para créditos hipotecarios y pólizas familiares: estructura vs. contenidos, hidrometeorológicos y RCE predios.',
    highlights: [
      'Separación clara de valor asegurable en estructura vs contenidos',
      'Amparo de eventos de la naturaleza (terremoto, inundación)',
      'Límites de responsabilidad civil por daños a vecinos',
    ],
    sampleCoverage: 'Estructura a Valor de Reconstrucción',
    sampleDeductible: 'Terremoto 2% Valor Asegurado',
  },
  {
    id: 'equipo_maquinaria',
    title: 'Maquinaria & Equipos',
    subtitle: 'Línea Amarilla, Industrial & Agrícola',
    norm: 'Código de Comercio (Art. 1083)',
    icon: Briefcase,
    badgeColor: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    desc: 'Protección para maquinaria en operación, tránsito y permanencia: rotura de maquinaria, vuelco, incendio y robo en faena.',
    highlights: [
      'Exigencias de mantenimiento preventivo y horómetro en contrato',
      'Cobertura de derrumbe, inundación y rescate de equipo',
      'Deducibles aplicados sobre valor de reposición a nuevo',
    ],
    sampleCoverage: 'Rotura de Maquinaria + Tránsito Nacional',
    sampleDeductible: '10% de la Pérdida, Mín. 5 SMMLV',
  },
  {
    id: 'casco_embarcacion',
    title: 'Cascos & Embarcaciones',
    subtitle: 'Fluvial, Marítimo & Portuario',
    norm: 'Código de Comercio Marítimo / Regulación DIMAR',
    icon: Globe,
    badgeColor: 'bg-cyan-100 text-cyan-800 border-cyan-200',
    desc: 'Auditoría de pólizas náuticas, remolcadores, lanchas y barcazas: avería gruesa, salvamento, P&I y zonas autorizadas.',
    highlights: [
      'Delimitación de zonas de navegación autorizadas por DIMAR',
      'Avería gruesa, gastos de salvamento y remolque',
      'Protección e Indemnización (P&I) para tripulación',
    ],
    sampleCoverage: 'Casco y Máquinas Institute Time Clauses (Hulls)',
    sampleDeductible: 'Deducible o franquicia por evento',
  },
];

export const CAPABILITIES: CapabilityItem[] = [
  {
    icon: BookOpen,
    title: 'Abogado Virtual RAG',
    description:
      'Genera dictámenes legales citando página y artículo exacto del clausulado registrado ante la SFC. Identifica argumentos de objeción y negociación al instante.',
  },
  {
    icon: FileCheck,
    title: 'Visor PDF con Evidencia Verbatim',
    description:
      'Haz clic en cualquier celda de la comparativa y el visor integrado salta automáticamente a la página del contrato con la cláusula resaltada en color.',
  },
  {
    icon: ShieldCheck,
    title: 'Detección de Coberturas Fantasma',
    description:
      'Identifica amparos prometidos en la carátula o cotización que no tienen respaldo en las condiciones generales de la aseguradora, evitando litigios.',
  },
  {
    icon: TrendingUp,
    title: 'Simulador de Riesgo en Deducibles',
    description:
      'Calcula el deducible monetario real en salarios mínimos (SMMLV 2026) y porcentajes de pérdida sobre el valor asegurable real del cliente.',
  },
  {
    icon: BarChart3,
    title: 'Ajuste Humano (HITL) y Notas',
    description:
      'Control total: edita coberturas, recalcula sumas aseguradas e inserta notas consultivas en Markdown personalizadas para el cliente final.',
  },
  {
    icon: FileText,
    title: 'Exportación Ejecutiva PDF y Excel',
    description:
      'Descarga informes listos para comités de compras y asambleas de copropiedad con cuadros de radar, análisis de brechas y cuadro de primas.',
  },
];

export const HOW_IT_WORKS_STEPS: HowItWorksStep[] = [
  {
    step: '01',
    icon: FileText,
    title: 'Sube las Cotizaciones',
    description:
      'Arrastra los PDFs de las diferentes aseguradoras y asocia el cliente o copropiedad.',
  },
  {
    step: '02',
    icon: Zap,
    title: 'Extracción & Cruzamiento RAG',
    description:
      'La IA extrae primas, amparos y deducibles, cruzándolos contra los clausulados registrados.',
  },
  {
    step: '03',
    icon: BarChart3,
    title: 'Revisión Técnica & Dictamen',
    description:
      'Revisa alertas de coberturas fantasma, notas del Abogado Virtual y deducibles críticos.',
  },
  {
    step: '04',
    icon: CheckCircle,
    title: 'Presenta & Gana el Negocio',
    description:
      'Exporta el informe ejecutivo en PDF o Excel y promueve la cotización ganadora a póliza.',
  },
];

export const TRADITIONAL_PAINS: string[] = [
  'Horas interminables transcribiendo primas y deducibles a hojas de Excel.',
  'Imposibilidad de leer clausulados de más de 120 páginas por cada cotización.',
  'Riesgo de recomendar pólizas que excluyen amparos exigidos por la Ley 675 o Ley 80.',
  'Sin respaldo de texto verbatim cuando la aseguradora objeta un siniestro.',
];

export const CSA_BENEFITS: string[] = [
  'Auditoría completa en menos de 2 minutos directamente desde los PDFs originales.',
  'Cruzamiento automático contra los clausulados reales registrados ante la SFC.',
  'Detección de alertas jurídicas y coberturas fantasma antes de presentar al cliente.',
  'Evidencia textual verbatim con enlace directo a la página y artículo del contrato.',
];

export const TESTIMONIALS: TestimonialItem[] = [
  {
    text: 'En un estudio de copropiedad con 4 aseguradoras, el dictamen del Abogado Virtual detectó que dos propuestas omitían la reconstrucción obligatoria del Art. 15. Ganamos la cuenta de inmediato demostrando la falta técnica de la competencia.',
    author: 'Carlos Rodríguez',
    role: 'Director Técnico de Firma Corredora',
    rating: 5,
  },
  {
    text: 'El visor interactivo que salta a la página exacta del PDF del clausulado nos ahorró semanas de discusiones. Le proyectamos la evidencia al cliente en la junta directiva y la decisión fue unánime.',
    author: 'Ana María Vélez',
    role: 'Gerente de Cuentas Corporativas',
    rating: 5,
  },
  {
    text: 'Administrar el portafolio de renovaciones con alertas automáticas a 60 y 30 días elevó nuestra retención de pólizas comerciales en más de un 25% este trimestre.',
    author: 'Jorge L. Pérez',
    role: 'Corredor de Seguros Independiente',
    rating: 5,
  },
];

export const FOOTER_DOMAINS: string[] = [
  'Copropiedades (Ley 675)',
  'Cumplimiento (Ley 80)',
  'Pyme & Comercial',
  'Salud & Medicina Prepagada',
  'Transporte de Carga',
  'Autos & Flotas Comerciales',
  'Vida Grupo & Personas',
  'Hogar & Habitacional',
  'Maquinaria & Equipos',
  'Casco Embarcación (DIMAR)',
];

export const FOOTER_CAPABILITIES: string[] = [
  'Abogado Virtual RAG',
  'Visor PDF Verbatim',
  'Validación Bidireccional',
  'Simulador de Deducibles',
  'Auditoría HITL y Notas',
  'Gestión de Renovaciones',
  'Reportes Ejecutivos PDF / Excel',
];
