export interface FunnelData {
  // Step 1
  packageId: string
  packageName: string
  packagePrice: number
  baseLocalPrice?: number
  packageIncludes?: string
  guestCount: number
  venueType: string
  // Custom Show Options
  bandHours: number
  djHours: number
  isDjWithTvs: boolean
  hasTemplete: boolean
  hasPista: boolean
  hasRobot: boolean
  hasPantalla: boolean
  // Step 2
  street: string
  houseNumber: string
  colonia: string
  zipCode?: string
  municipio: string
  address: string
  city: string
  state: string
  isOutsideZone: boolean
  viaticosAmount: number
  viaticosLabel: string
  mapsLink?: string
  distanceKm?: number
  durationSec?: number
  tollCost?: number
  fuelCost?: number
  requiresManualQuote?: boolean
  // Step 3
  requestedDate: string
  startTime: string
  endTime: string
  // Step 4
  paymentMethod: string
  depositAmount: number
  // Step 5 (Registro)
  clientName: string
  clientPhone: string
  clientEmail: string
  originalPrice?: number
  // Promo
  promoCode?: string
  discountAmount?: number
  lineItems?: Array<{ id?: string; description: string; quantity: number; unitCost: number; lineTotal?: number }>
  // Result
  bookingId: string
  shortId: string
  isPublic?: boolean
  clientProvidesAudio?: boolean
  clientProvidesContract?: boolean
  invoice?: boolean
  vehicleType?: string
}
