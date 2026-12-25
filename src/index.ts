/**
 * Official Node.js SDK for Oil Price API
 *
 * Get source-timestamped current and historical commodity data in Node.js applications.
 *
 * @packageDocumentation
 */

import { createHmac, timingSafeEqual } from "node:crypto";

export { OilPriceAPI } from "./client.js";
export type { APIResponse } from "./client.js";
export { SDK_VERSION, SDK_NAME } from "./version.js";
export { MAX_PER_PAGE, DEFAULT_PER_PAGE } from "./types.js";
export type {
  OilPriceAPIConfig,
  RetryStrategy,
  BillingWarning,
  Price,
  LatestPricesOptions,
  HistoricalPricesOptions,
  HistoricalPeriod,
  AggregationInterval,
  Commodity,
  CommoditiesResponse,
  CommodityCategory,
  CategoriesResponse,
  DataConnectorPrice,
  DataConnectorOptions,
  DemoPrice,
  DemoPricesResponse,
  DemoCommoditiesResponse,
} from "./types.js";
export type {
  DieselPrice,
  DieselStation,
  DieselStationsResponse,
  GetDieselStationsOptions,
} from "./resources/diesel.js";
export type {
  PriceAlert,
  CreateAlertParams,
  UpdateAlertParams,
  AlertOperator,
  AlertTrigger,
  AlertAnalyticsEntry,
  AlertAnalyticsPagination,
  AlertAnalyticsHistory,
  WebhookTestResponse as AlertWebhookTestResponse,
} from "./resources/alerts.js";
export type {
  FuturesPrice,
  HistoricalFuturesPrice,
  HistoricalFuturesOptions,
  FuturesOHLC,
  IntradayPrice,
  IntradayFuturesData,
  FuturesSpread,
  FuturesCurvePoint,
  FuturesCurveData,
  FuturesCurveContract,
  ContinuousContractPrice,
  ContinuousFuturesData,
  ContinuousFrontMonth,
  ContinuousFuturesFamily,
  FuturesSpreadHistoryPoint,
  FuturesSpreadHistory,
  FuturesContractFamilySlug,
  SettlementCurve,
  SettlementCurveContract,
  SettlementCurveSlug,
  SettlementHistory,
  SettlementHistoryOptions,
} from "./resources/futures.js";
export {
  FUTURES_CONTRACTS,
  FUTURES_FAMILY_SLUGS,
  FuturesContractFamily,
  SettlementCurveFamily,
} from "./resources/futures.js";
export type {
  MetricsDateRangeOptions,
  MetricChanges,
  HistoryPeriod,
  HistoryCoverage,
  PricedLeg,
  BenchmarkBasis,
  CrackSpreadComponents,
  CrackSpread,
  CrackSpreadList,
  CrackSpreadPoint,
  CrackSpreadHistory,
  CrackSpreadOptions,
  CrackSpreadHistoryOptions,
  CrackSpreadAllOptions,
  GasoilCrackLeg,
  GasoilCrackConversion,
  GasoilCrackSpread,
  BasisSpread,
  BasisSpreadPoint,
  BasisSpreadHistory,
  CurveMonth,
  CurveStructureSpreads,
  CurveStructure,
  MarginCrudeInput,
  MarginProduct,
  RefineryMargin,
  RefineryMarginPoint,
  RefineryMarginHistory,
  RefineryMarginOptions,
  RefineryMarginHistoryOptions,
  PhysicalPremiumLeg,
  PhysicalPremium,
  PhysicalPremiumPoint,
  PhysicalPremiumHistory,
  PhysicalPremiumOptions,
  PhysicalPremiumHistoryOptions,
  SparkSpreadMarket,
  SparkSpreadDispatchSignal,
  SparkSpreadRegime,
  SparkSpreadLeg,
  SparkSpreadComponents,
  SparkSpreadPlant,
  SparkSpreadHistoricalContext,
  SparkSpreadFleetEconomics,
  SparkSpread,
  SparkSpreadList,
  SparkSpreadPoint,
  SparkSpreadHistory,
  SparkSpreadOptions,
  SparkSpreadAllOptions,
  SparkSpreadHistoryOptions,
  SpreadType,
  SpreadValue,
  HistoricalSpreadValue,
  HistoricalSpreadOptions,
} from "./resources/spreads.js";
export { SpreadsResource } from "./resources/spreads.js";
export type {
  OilParity,
  EnergyEquivalent,
  FuelSwitchingContext,
  FuelSwitching,
  FuelSwitchingPoint,
  FuelSwitchingHistory,
  FuelSwitchingOptions,
  FuelSwitchingHistoryOptions,
  PriceContextDetail,
  RelatedSpread,
  PriceContext,
  PriceContextOptions,
  StorageCurrent,
  StorageDrawRate,
  StorageSeasonal,
  StorageAnomalies,
  StorageRange,
  StorageAnalytics,
  StorageAnalyticsOptions,
  MarketAnnotation,
  MarketAnnotations,
  MarketAnnotationsBatch,
  CftcSpeculativePosition,
  CftcCommercialPosition,
  CftcPositions,
  CftcPositioning,
  CftcPositioningPoint,
  CftcPositioningHistory,
  CftcPositioningOptions,
  CftcPositioningHistoryOptions,
  IndicatorType,
  FuelSwitchingIndicator,
  PriceContextIndicator,
  StorageAnalyticsIndicator,
  AnnotationIndicator,
  CFTCPositioningIndicator,
} from "./resources/indicators.js";
export { IndicatorsResource, ANNOTATIONS_BATCH_MAX_CODES } from "./resources/indicators.js";
export { RawResource } from "./resources/raw.js";
export type {
  StorageData,
  HistoricalStorageData,
  HistoricalStorageOptions,
} from "./resources/storage.js";
export type {
  RigCountCode,
  RigCountRegionName,
  RigCountObservation,
  RigCountData,
  HistoricalRigCountData,
  CurrentRigCounts,
  RigCountPagination,
  RigCountPeriodCoverage,
  RigCountsPage,
  LatestRigCountOptions,
  HistoricalRigCountOptions,
  RigCountChange,
  RigCountSummary,
  RigCountTrendPeriod,
  RigCountTrendOptions,
  RigCountTrendMetrics,
  RigCountTrend,
} from "./resources/rig-counts.js";
export { RIG_COUNT_MAX_PER_PAGE } from "./resources/rig-counts.js";
export type {
  BunkerPortInfo,
  BunkerFuelPrice,
  BunkerSpreadValue,
  BunkerResponseMetadata,
  PortPricesEntry,
  AllBunkerPrices,
  PortBunkerPrices,
  PortPriceComparison,
  PortToPortSpreadDetail,
  BunkerFuelSpreads,
  HistoricalBunkerPrice,
  HistoricalBunkerData,
  BunkerExportRow,
  HistoricalBunkerOptions,
  BunkerSpreadOptions,
} from "./resources/bunker-fuels.js";
export type {
  PerformanceMetrics,
  PerformanceOptions,
  StatisticalAnalysis,
  CorrelationAnalysis,
  CorrelationOptions,
  TrendAnalysis,
  TrendOptions,
  SpreadAnalysis,
  SpreadOptions,
  ForecastOptions,
  PriceForecast as AnalyticsPriceForecast,
} from "./resources/analytics.js";
export type { MonthlyForecast, ForecastAccuracy, ArchivedForecast } from "./resources/forecasts.js";
export type {
  DataQualitySummary,
  DataQualityReportMeta,
  DataQualityReport,
} from "./resources/data-quality.js";
export type {
  DrillingIntelligenceData,
  LatestDrillingData,
  DrillingSummary,
  DrillingTrend,
  FracSpreadData,
  WellPermitData,
  DUCWellData,
  CompletionData,
  WellsDrilledData,
  BasinDrillingData,
} from "./resources/drilling.js";
export type {
  WellTimelineEvent,
  WellTimeline,
  RigCountRecord,
  RigCountReport,
  RigCountReportSummary,
  RigCountTotals,
  RigCountRegionChange,
  RigCountTopState,
  RigCountDrillingType,
  RigCountByBasin,
  RigCountByState,
  HistoricalRigCount,
  OilInventoryRecord,
  OilInventorySummary,
  InventoryByProduct,
  HistoricalInventory,
  CushingInventory,
  OPECProductionRecord,
  TotalOPECProduction,
  ProductionByCountry,
  HistoricalProduction,
  TopProducer,
  DrillingProductivityRecord,
  DrillingProductivitySummary,
  DUCWellInventory,
  ProductivityByBasin,
  HistoricalProductivity,
  ProductivityTrend,
  ForecastRecord,
  ForecastSummary,
  PriceForecast,
  ProductionForecast,
  HistoricalForecast,
  ForecastComparison,
  WellPermitRecord,
  WellPermitSummary,
  PermitsByState,
  PermitsByOperator,
  PermitsByFormation,
  WellPermitSearchQuery,
  LatestWellPermit,
  WellPermitLatestResponse,
  WellPermitsPage,
  WellPermitsByStatePage,
  WellPermitsByOperatorPage,
  WellPermitsByFormationPage,
  FracFocusRecord,
  FracFocusSummary,
  DisclosuresByState,
  DisclosuresByOperator,
  ChemicalUsage,
  WellChemical,
  FracFocusSearchQuery,
  FracFocusDisclosure,
  FracFocusPage,
  FracFocusByStatePage,
  FracFocusByOperatorPage,
  FracFocusChemicalQuery,
  FracFocusByChemicalPage,
  EIPageOptions,
  EIPageMeta,
} from "./resources/ei/index.js";
export type {
  MarketBrief,
  MarketBriefCommodity,
  MarketBriefForecast,
  MarketBriefOptions,
} from "./resources/market-brief.js";
export type {
  Subscription,
  SubscriptionStatus,
  SubscriptionSource,
  SubscriptionInterval,
  CreateSubscriptionParams,
  UpdateSubscriptionParams,
  SubscriptionEvent,
  SubscriptionEventsResult,
  SubscriptionEventsOptions,
} from "./resources/subscriptions.js";
export { SubscriptionsResource, intervalToSeconds } from "./resources/subscriptions.js";
export {
  verifyOilPriceResponse,
  extractSignatureReceipt,
  clearJwksCache,
  DEFAULT_JWKS_URL,
  DEFAULT_VERIFY_URL,
  DEFAULT_JWKS_CACHE_TTL_MS,
} from "./verification.js";
export type {
  Ed25519Jwk,
  JwksDocument,
  HeaderInput,
  SignatureReceipt,
  VerifyResponseOptions,
  OnlineVerifyRequest,
  OnlineVerifyResult,
} from "./verification.js";
export { EtagCache, DEFAULT_ETAG_CACHE_MAX_ENTRIES } from "./etag-cache.js";
export type { EtagCacheEntry } from "./etag-cache.js";
export {
  calculateFuelSurcharge,
  DEFAULT_FSC_BASE_PRICE,
  DEFAULT_FSC_MPG,
  DEFAULT_FSC_INCREMENT,
  DEFAULT_FSC_PERCENT_PER_INCREMENT,
} from "./fuel-surcharge-calculator.js";
export type {
  FuelSurchargeCalculationInput,
  FuelSurchargeCalculation,
} from "./fuel-surcharge-calculator.js";
export {
  FuelSurchargeResource,
  LtlFuelSurchargeResource,
  ParcelFuelSurchargeResource,
  FUEL_SURCHARGE_MAX_PER_PAGE,
} from "./resources/fuel-surcharge.js";
export type {
  LtlFuelSurchargeCarrier,
  ParcelFuelSurchargeCarrier,
  ParcelServiceLevel,
  LtlCarrierArg,
  ParcelCarrierArg,
  ParcelServiceLevelArg,
  FuelSurchargeDieselBand,
  FuelSurchargeRate,
  ParcelFuelSurchargeRate,
  ParcelCarrierFuelSurcharges,
  FuelSurchargePageMeta,
  FuelSurchargeHistoryPage,
  FuelSurchargePageOptions,
  ParcelLatestOptions,
  ParcelHistoryOptions,
  FuelSurchargeFromLatestPriceOptions,
} from "./resources/fuel-surcharge.js";
export { WellProductionResource } from "./resources/well-production.js";
export type {
  WellProductionRecord,
  StateProductionSummary,
  WellProductionSummary,
  StatesProductionResponse,
  StateProductionDetail,
  WellProductionDetail,
  TopProducingWell,
  TopProducersResponse,
  StatesOptions,
  StateDetailOptions,
  TopProducersOptions,
  CycleTimeStats,
  CycleTimeWell,
  CycleTimeAnalysis,
  CycleTimeCohort,
  CycleTimeCohortsResponse,
  CycleTimeQuery,
  CycleTimeCohortsQuery,
} from "./resources/well-production.js";
export type {
  WebhookEndpoint,
  CreateWebhookParams,
  UpdateWebhookParams,
  WebhookTestResponse as WebhookTestResult,
  WebhookEvent,
} from "./resources/webhooks.js";
export type {
  DataSourceType,
  DataSourceStatus,
  DataSource,
  CreateDataSourceParams,
  UpdateDataSourceParams,
  DataSourceTestResponse,
  DataSourceLog,
  DataSourceHealth,
  CredentialRotationResponse,
} from "./resources/data-sources.js";
export {
  OilPriceAPIError,
  AuthenticationError,
  PaymentRequiredError,
  RateLimitError,
  NotFoundError,
  ServerError,
  ValidationError,
  TimeoutError,
  errorFromResponse,
  isHTTPError,
  isAuthenticationError,
  isPaymentRequiredError,
  isQuotaError,
  isEntitlementError,
  isNotFoundError,
  isRateLimitError,
  isServerError,
} from "./errors.js";
export type { OilPriceAPIErrorDetails } from "./errors.js";
export { DieselResource } from "./resources/diesel.js";
export { AlertsResource } from "./resources/alerts.js";
export { CommoditiesResource } from "./resources/commodities.js";
export { ConstraintsResource } from "./resources/constraints.js";
export type {
  ConstraintMonitorRegion,
  ConstraintMonitorCategory,
  ConstraintMonitorApiStatus,
  ConstraintPadd,
  ConstraintMonitor,
  ConstraintMonitorsFilters,
  ConstraintMonitorsResponse,
  ConstraintMonitorsOptions,
  ConstraintComponentSource,
  ConstraintComponent,
  ConstraintRegionSnapshot,
} from "./resources/constraints.js";
export { FuturesResource } from "./resources/futures.js";
export { StorageResource } from "./resources/storage.js";
export { RigCountsResource } from "./resources/rig-counts.js";
export { BunkerFuelsResource } from "./resources/bunker-fuels.js";
export { AnalyticsResource } from "./resources/analytics.js";
export { ForecastsResource } from "./resources/forecasts.js";
export { DataQualityResource } from "./resources/data-quality.js";
export { DrillingIntelligenceResource } from "./resources/drilling.js";
export {
  EnergyIntelligenceResource,
  EIRigCountsResource,
  EIOilInventoriesResource,
  EIOPECProductionResource,
  EIDrillingProductivityResource,
  EIForecastsResource,
  EIWellPermitsResource,
  EIFracFocusResource,
} from "./resources/ei/index.js";
export { WebhooksResource } from "./resources/webhooks.js";
export { DataSourcesResource } from "./resources/data-sources.js";
export {
  StreamingResource,
  PriceStreamSubscription,
  ENERGY_PRICES_CHANNEL,
} from "./resources/streaming.js";
export type {
  StreamPricesOptions,
  PriceUpdateHandler,
  StreamMessage,
  WelcomeMessage,
  PriceUpdateMessage,
  RigCountUpdateMessage,
  StreamedPrice,
  StreamedPriceMap,
} from "./resources/streaming.js";

/**
 * Standalone webhook signature verification.
 *
 * Convenience function for verifying webhook signatures without
 * instantiating a full client.
 *
 * @example
 * ```typescript
 * import { verifyWebhookSignature } from 'oilpriceapi';
 *
 * const isValid = verifyWebhookSignature(rawBody, signatureHeader, secret);
 * ```
 */
export function verifyWebhookSignature(
  payload: string | Buffer,
  signature: string,
  secret: string,
): boolean {
  const expectedSignature = "sha256=" + createHmac("sha256", secret).update(payload).digest("hex");

  try {
    return timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(signature));
  } catch {
    return false;
  }
}
