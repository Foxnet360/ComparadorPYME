import React, { useEffect, useState } from 'react';
import { UserRole, ExecutiveAnalyticsData, Ally } from '../types';
import { analyticsService } from '../services/analyticsService';
import { formatCOPMillions } from '../utils/formatCurrency';
import {
  BarChart3,
  TrendingUp,
  Clock,
  DollarSign,
  ShieldCheck,
  Building2,
  UserCheck,
  Sparkles,
  ArrowLeft,
  PieChart,
  Users,
  Activity,
  Award,
  Database,
  Scale,
  Lock,
  Info,
} from 'lucide-react';

interface ExecutiveAnalyticsProps {
  initialRole?: UserRole;
  currentUserRole?: UserRole;
  onBackToDashboard?: () => void;
}

export const ExecutiveAnalytics: React.FC<ExecutiveAnalyticsProps> = ({
  initialRole = 'super_admin',
  currentUserRole,
  onBackToDashboard,
}) => {
  const effectiveInitialRole = currentUserRole || initialRole;
  const isSuperAdminUser =
    currentUserRole === 'super_admin' || (!currentUserRole && initialRole === 'super_admin');

  const [role, setRole] = useState<UserRole>(effectiveInitialRole);
  const [selectedAllyId, setSelectedAllyId] = useState<string>('ally-100');
  const [simulateDemo, setSimulateDemo] = useState<boolean>(false);
  const [data, setData] = useState<ExecutiveAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [allies, setAllies] = useState<Ally[]>(analyticsService.getAvailableAllies());

  useEffect(() => {
    let isMounted = true;
    analyticsService.fetchAllies().then((list) => {
      if (isMounted && list && list.length > 0) {
        setAllies(list);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [role, selectedAllyId, simulateDemo]);

  const loadAnalytics = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await analyticsService.getExecutiveAnalytics(
        role,
        'user-tech-1',
        selectedAllyId,
        simulateDemo
      );
      setData(result);
    } catch (err) {
      console.error('Error loading analytics:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar la analítica ejecutiva. Por favor intente nuevamente.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 transition-opacity duration-300 max-w-7xl mx-auto pb-12">
      {/* Navigation & Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center space-x-4">
          {onBackToDashboard && (
            <button
              type="button"
              onClick={onBackToDashboard}
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors"
              title="Volver al Panel de Control"
              aria-label="Volver al Panel de Control"
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                Módulo de Analítica Ejecutiva
              </h2>
              <span className="px-2.5 py-0.5 bg-indigo-100 text-indigo-700 rounded-full text-xs font-bold uppercase tracking-wider">
                RBAC Multi-Tenant
              </span>
              <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-full text-xs font-bold uppercase tracking-wider flex items-center space-x-1">
                <Database size={11} className="inline mr-1" />
                DaaS Ready
              </span>
            </div>
            <p className="text-slate-500 text-sm mt-0.5">
              Tablero estratégico adaptativo de rendimiento técnico, conversión e Inteligencia
              Actuarial
            </p>
          </div>
        </div>

        {/* Role Control: Super Admin can toggle views for audit; other roles are strictly locked */}
        {isSuperAdminUser ? (
          <div className="flex items-center space-x-2">
            <div className="bg-slate-100 p-1.5 rounded-xl flex items-center space-x-1 border border-slate-200">
              <button
                onClick={() => setRole('super_admin')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 ${
                  role === 'super_admin'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Vista Global de Plataforma y Activos DaaS"
              >
                <ShieldCheck size={14} />
                <span>Super Admin</span>
              </button>

              <button
                onClick={() => setRole('ally_admin')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 ${
                  role === 'ally_admin'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Simular vista de Director de Firma Corredora"
              >
                <Building2 size={14} />
                <span>Admin Aliado</span>
              </button>

              <button
                onClick={() => setRole('ally_technical')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 ${
                  role === 'ally_technical'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Simular vista de Analista Técnico"
              >
                <UserCheck size={14} />
                <span>Técnico Analista</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-slate-100 px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 flex items-center space-x-2">
            <Lock size={14} className="text-slate-400" />
            <span>
              {role === 'ally_admin'
                ? 'Perfil: Director de Firma Corredora'
                : 'Perfil: Técnico Analista'}
            </span>
          </div>
        )}

        <div className="flex items-center space-x-2">
          <button
            onClick={() => setSimulateDemo(!simulateDemo)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 border ${
              simulateDemo
                ? 'bg-amber-500 text-white border-amber-600 shadow-sm'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
            title="Alternar entre métricas de base de datos en vivo y simulación demostrativa"
          >
            <Activity size={14} />
            <span>{simulateDemo ? 'Modo Demo (Activo)' : 'Datos en Vivo'}</span>
          </button>
        </div>
      </div>

      {/* Role Context Bar & Ally Selector */}
      <div className="bg-indigo-900 text-white p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-white/10 rounded-xl">
            {role === 'super_admin' && <ShieldCheck size={22} className="text-indigo-300" />}
            {role === 'ally_admin' && <Building2 size={22} className="text-indigo-300" />}
            {role === 'ally_technical' && <UserCheck size={22} className="text-indigo-300" />}
          </div>
          <div>
            <div className="text-xs text-indigo-300 uppercase font-semibold tracking-wider">
              {role === 'super_admin'
                ? 'Modo: Administrador General de Plataforma (Global Multi-Aliado & DaaS Core)'
                : role === 'ally_admin'
                  ? 'Modo: Director Técnico / Admin de Firma Corredora'
                  : 'Modo: Autogestión de Técnico Analista'}
            </div>
            <div className="text-base font-bold">
              {role === 'super_admin'
                ? 'Consolidado de Red Multi-Aliados & Benchmarks de Mercado DaaS'
                : data?.allyName || 'Correduría Andina de Seguros S.A.'}
            </div>
          </div>
        </div>

        {/* Ally Selector Dropdown (only for Super Admin auditing allies) */}
        {role === 'super_admin' && (
          <div className="flex items-center space-x-2">
            <label className="text-xs text-indigo-200 font-medium">Filtrar Aliado:</label>
            <select
              value={selectedAllyId}
              onChange={(e) => setSelectedAllyId(e.target.value)}
              className="bg-indigo-950 text-white border border-indigo-700 text-xs font-semibold px-3 py-1.5 rounded-xl outline-none focus:ring-2 focus:ring-indigo-400"
            >
              {allies.map((ally) => (
                <option key={ally.id} value={ally.id}>
                  {ally.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Simulated / Benchmark Data Indicator */}
      {data?.isSimulated && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 px-4 flex items-center justify-between text-xs text-amber-900 shadow-sm">
          <div className="flex items-center space-x-2">
            <Activity size={16} className="text-amber-600 shrink-0" />
            <span>
              <strong>Datos de referencia / simulación:</strong> No se registraron cotizaciones
              previas en la base de datos para este perfil. Se visualizan indicadores de referencia
              (benchmarks) del modelo de negocio.
            </span>
          </div>
          <span className="font-semibold px-2 py-0.5 bg-amber-200/60 text-amber-900 rounded-md text-[10px] uppercase tracking-wide shrink-0 ml-2">
            Modo Benchmark
          </span>
        </div>
      )}

      {loading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center text-slate-400 font-medium">
          Cargando analítica ejecutiva server-side...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="bg-white p-8 rounded-2xl border border-rose-200 text-center space-y-4 shadow-sm"
        >
          <p className="text-sm font-semibold text-rose-700">{error}</p>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors"
          >
            Reintentar
          </button>
        </div>
      ) : !data ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center text-slate-500 font-medium space-y-3">
          <p>No se encontraron datos de analítica disponibles.</p>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <>
          {/* Top 4 Executive KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* KPI 1: Volumen */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  {role === 'ally_technical' ? 'Mis Comparaciones' : 'Comparaciones Totales'}
                </div>
                <div className="text-2xl font-extrabold text-slate-900">
                  {data.totalComparisons}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {role === 'super_admin'
                    ? 'En todas las firmas corredoras'
                    : 'Estudios procesados'}
                </div>
              </div>
              <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl">
                <BarChart3 size={22} />
              </div>
            </div>

            {/* KPI 2: Conversión */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Tasa de Conversión
                </div>
                <div className="text-2xl font-extrabold text-emerald-600">
                  {data.conversionRate}%
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {data.soldCount} pólizas cerradas ganadas
                </div>
              </div>
              <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
                <TrendingUp size={22} />
              </div>
            </div>

            {/* KPI 3: Prima Total */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Prima Total Comparada
                </div>
                <div className="text-xl font-extrabold text-slate-900">
                  {formatCOPMillions(data.totalPremium)}
                </div>
                <div className="text-xs text-slate-500 mt-1">Volumen económico negociado</div>
              </div>
              <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                <DollarSign size={22} />
              </div>
            </div>

            {/* KPI 4: Tiempo Medio */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Tiempo Promedio / Estudio
                </div>
                <div className="text-2xl font-extrabold text-indigo-600">
                  {data.avgProcessTimeMinutes} min
                </div>
                <div className="text-xs text-slate-500 mt-1">Vs. 3.5 hrs de análisis manual</div>
              </div>
              <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
                <Clock size={22} />
              </div>
            </div>
          </div>

          {/* DaaS Assets & Repository Telemetry (Super Admin View) */}
          {role === 'super_admin' && (
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-6 border border-slate-800 shadow-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="flex items-center space-x-2">
                  <Database className="text-emerald-400" size={20} />
                  <h3 className="font-bold text-base text-white">
                    Gobernanza de Activos de Datos DaaS (Data as a Service)
                  </h3>
                </div>
                <span className="px-3 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-full text-xs font-bold w-fit">
                  Habeas Data Ley 1581: 100% Anonimizado
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
                <div className="bg-white/5 p-3.5 rounded-xl border border-white/10">
                  <div className="text-xs text-slate-400">Cotizaciones Despersonalizadas</div>
                  <div className="text-xl font-bold text-emerald-400">
                    {data.daasMetrics?.totalSnapshots ?? 142}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    En public.daas_market_snapshots
                  </div>
                </div>

                <div className="bg-white/5 p-3.5 rounded-xl border border-white/10">
                  <div className="text-xs text-slate-400">Ramos Aseguradores</div>
                  <div className="text-xl font-bold text-white">
                    {data.daasMetrics?.activeDomains ?? 8}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    PYME, Autos, Coprop., Hogar...
                  </div>
                </div>

                <div className="bg-white/5 p-3.5 rounded-xl border border-white/10">
                  <div className="text-xs text-slate-400">Compañías Catalogadas</div>
                  <div className="text-xl font-bold text-white">
                    {data.daasMetrics?.activeInsurers ?? 12}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Aseguradoras en Colombia</div>
                </div>

                <div className="bg-white/5 p-3.5 rounded-xl border border-white/10">
                  <div className="text-xs text-slate-400">Ingesta Últimos 30 Días</div>
                  <div className="text-xl font-bold text-indigo-300">
                    +{data.daasMetrics?.monthlyIngestionRate ?? 38}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Snapshots incorporados</div>
                </div>
              </div>
            </div>
          )}

          {/* DaaS Market Benchmark Panel (Ally Admin & Super Admin) */}
          {(role === 'ally_admin' || role === 'super_admin') && (
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center space-x-2">
                  <Scale className="text-indigo-600" size={20} />
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">
                      Benchmark de Mercado DaaS (Índice de Precios CSA & Dispersión Actuarial)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Dispersión de tarifas de mercado para el ramo PYME Multirriesgo en Colombia
                      (Muestra anonimizada)
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-full text-xs font-bold shrink-0 w-fit">
                  Muestra: {data.marketBenchmark?.sampleSize ?? 48} cotizaciones
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 relative group">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-1">
                    <span>Percentil 25 (Tarifa Competitiva)</span>
                    <span
                      className="cursor-help text-slate-400 hover:text-indigo-600 transition-colors"
                      title="Primer cuartil actuarial (Q1): El 25% de las cotizaciones del mercado están por debajo de esta prima. Define el umbral de precios agresivos de entrada."
                    >
                      <Info size={14} />
                    </span>
                  </div>
                  <div className="text-lg font-extrabold text-slate-900">
                    {formatCOPMillions(data.marketBenchmark?.percentile25 ?? 3800000)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    El 25% más económico del mercado
                  </div>
                </div>

                <div className="p-4 bg-indigo-50/60 rounded-xl border border-indigo-100 relative group">
                  <div className="flex items-center justify-between text-xs text-indigo-700 font-semibold mb-1">
                    <span>Mediana de Mercado (P50)</span>
                    <span
                      className="cursor-help text-indigo-400 hover:text-indigo-700 transition-colors"
                      title="Mediana actuarial (Q2): Valor central donde el 50% de pólizas es más económico y el 50% más costoso. Es la métrica líder por inmunidad a valores atípicos."
                    >
                      <Info size={14} />
                    </span>
                  </div>
                  <div className="text-xl font-extrabold text-indigo-900">
                    {formatCOPMillions(data.marketBenchmark?.medianPremiumAnnual ?? 4500000)}
                  </div>
                  <div className="text-[11px] text-indigo-600/80 mt-1">
                    Tarifa media de referencia del sector
                  </div>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 relative group">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-1">
                    <span>Percentil 75 (Tarifa Alta)</span>
                    <span
                      className="cursor-help text-slate-400 hover:text-indigo-600 transition-colors"
                      title="Tercer cuartil actuarial (Q3): El 75% del mercado cotiza por debajo de este monto. Refleja ofertas premium con mayor cobertura o menor deducible."
                    >
                      <Info size={14} />
                    </span>
                  </div>
                  <div className="text-lg font-extrabold text-slate-900">
                    {formatCOPMillions(data.marketBenchmark?.percentile75 ?? 5600000)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    El 25% más costoso del mercado
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Super Admin AI Benchmarks Banner */}
          {role === 'super_admin' && data.aiBenchmarks && (
            <div className="bg-slate-900 text-white rounded-2xl p-6 border border-slate-800 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Sparkles className="text-indigo-400" size={20} />
                  <h3 className="font-bold text-base">
                    Benchmarks Globales del Motor IA Gemini 3.5 & Supabase Vector
                  </h3>
                </div>
                <span className="px-3 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-full text-xs font-bold">
                  Precisión Ontológica: {data.aiBenchmarks.overallAccuracy}%
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                <div className="bg-white/5 p-3.5 rounded-xl border border-white/10">
                  <div className="text-xs text-slate-400">Match Tesauro Exacto</div>
                  <div className="text-lg font-bold text-white">
                    {data.aiBenchmarks.thesaurusExactRate}%
                  </div>
                </div>

                <div className="bg-white/5 p-3.5 rounded-xl border border-white/10">
                  <div className="text-xs text-slate-400">Fuzzy Similarity Match</div>
                  <div className="text-lg font-bold text-white">
                    {data.aiBenchmarks.fuzzyMatchRate}%
                  </div>
                </div>

                <div className="bg-white/5 p-3.5 rounded-xl border border-white/10">
                  <div className="text-xs text-slate-400">Vector Embeddings (3072d)</div>
                  <div className="text-lg font-bold text-white">
                    {data.aiBenchmarks.embeddingMatchRate}%
                  </div>
                </div>

                <div className="bg-white/5 p-3.5 rounded-xl border border-white/10">
                  <div className="text-xs text-slate-400">Latencia Promedio API</div>
                  <div className="text-lg font-bold text-indigo-300">
                    {data.aiBenchmarks.avgApiLatencyMs} ms
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Breakdown Grids */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Domain Breakdown (8 Ramos) */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-bold text-slate-900 flex items-center space-x-2">
                  <PieChart className="text-indigo-600" size={18} />
                  <span>Distribución por Ramo de Seguro (8 Ramos)</span>
                </h3>
                <span className="text-xs text-slate-400 font-medium">Volumen Relativo</span>
              </div>

              <div className="space-y-3">
                {data.domainDistribution.map((item) => (
                  <div key={item.domainId} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-slate-700">
                      <span>{item.domainName}</span>
                      <span className="text-indigo-600">
                        {item.count} estudios ({item.percentage}%)
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-2 rounded-full transition-all duration-500"
                        style={{ width: `${item.percentage}%` }}
                      ></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Insurer Market Share */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-bold text-slate-900 flex items-center space-x-2">
                  <Activity className="text-emerald-600" size={18} />
                  <span>Participación por Compañía Aseguradora</span>
                </h3>
                <span className="text-xs text-slate-400 font-medium">
                  Frecuencia en Cotizaciones
                </span>
              </div>

              <div className="space-y-3">
                {data.insurerDistribution.map((ins, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100"
                  >
                    <div className="font-bold text-sm text-slate-800">{ins.insurerName}</div>
                    <div className="text-xs font-bold text-slate-600">
                      <span className="text-indigo-600 mr-2">{ins.count} cotizaciones</span>
                      <span className="bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">
                        {ins.percentage}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Team Performance Table (for Ally Admin and Super Admin) */}
          {data.analystPerformance && data.analystPerformance.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden space-y-0">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-base flex items-center space-x-2">
                    <Users className="text-indigo-600" size={18} />
                    <span>Rendimiento Técnico por Analista Dependiente</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Producción individual, velocidad de entrega y efectividad comercial del equipo
                  </p>
                </div>
                <span className="px-3 py-1 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold">
                  {data.analystPerformance.length} Analistas
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-500 font-semibold uppercase text-xs tracking-wider">
                    <tr>
                      <th className="px-6 py-4">Técnico Analista</th>
                      <th className="px-6 py-4">Comparaciones</th>
                      <th className="px-6 py-4">Pólizas Ganadas</th>
                      <th className="px-6 py-4">Conversión %</th>
                      <th className="px-6 py-4">Prima Total</th>
                      <th className="px-6 py-4">Tiempo Medio</th>
                      <th className="px-6 py-4">Especialidad Ramo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.analystPerformance.map((analyst) => (
                      <tr
                        key={analyst.analystId}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="px-6 py-4 font-bold text-slate-900 flex items-center space-x-2">
                          <Award size={16} className="text-amber-500 flex-shrink-0" />
                          <span>{analyst.analystName}</span>
                        </td>
                        <td className="px-6 py-4 font-semibold text-slate-800">
                          {analyst.totalComparisons}
                        </td>
                        <td className="px-6 py-4 text-emerald-600 font-bold">
                          {analyst.soldCount}
                        </td>
                        <td className="px-6 py-4">
                          <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 font-extrabold rounded-full text-xs">
                            {analyst.conversionRate}%
                          </span>
                        </td>
                        <td className="px-6 py-4 text-slate-700 font-semibold">
                          {formatCOPMillions(analyst.totalPremium)}
                        </td>
                        <td className="px-6 py-4 text-indigo-600 font-medium">
                          {analyst.avgTimeMinutes} min
                        </td>
                        <td className="px-6 py-4 text-xs font-semibold text-slate-600">
                          <span className="bg-slate-100 px-2 py-1 rounded-md">
                            {analyst.topDomain}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ExecutiveAnalytics;
