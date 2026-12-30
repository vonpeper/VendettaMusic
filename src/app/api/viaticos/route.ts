// src/app/api/viaticos/route.ts

import { NextResponse } from "next/server";
import {
  calculateViaticos,
  evaluateMapsCoordinatesZone,
  LOCAL_COVERAGE_RADIUS_KM,
  resolveZoneClassification,
  roundTo100,
} from "@/lib/viaticos/googleMaps";
import { calcularViatcos, isLocalCity } from "@/lib/viaticos";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { computeViaticosFormulaBreakdown } from "@/lib/viaticosConfig";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const destination = searchParams.get("destination")?.trim() || "";
  const mapsLink = searchParams.get("mapsLink")?.trim() || "";
  const vehicle = searchParams.get("vehicle") || "escape_2014";
  const vehiclesParam = Number(searchParams.get("vehicles"));
  const vehicleCountOverride =
    !isNaN(vehiclesParam) && vehiclesParam >= 1 && vehiclesParam <= 10
      ? Math.round(vehiclesParam)
      : undefined;

  if (!destination && !mapsLink) {
    return NextResponse.json({ error: "Falta el parámetro destination o mapsLink" }, { status: 400 });
  }

  // Prioridad absoluta a coordenadas GPS si existe enlace de Google Maps (propio o dentro de destination)
  const candidateUrl = mapsLink.startsWith("http")
    ? mapsLink
    : destination.startsWith("http")
    ? destination
    : "";

  const session = await auth().catch(() => null);
  const isAdmin = session?.user?.role === "ADMIN";

  try {
    if (candidateUrl) {
      const gpsCheck = await evaluateMapsCoordinatesZone(candidateUrl, LOCAL_COVERAGE_RADIUS_KM);
      if (gpsCheck.hasCoordinates) {
        if (!gpsCheck.isOutsideZone) {
          return NextResponse.json({
            viaticosAmount: 0,
            tollCost: 0,
            fuelCost: 0,
            distanceKm: gpsCheck.distanceKm ?? 15,
            durationSec: Math.round((gpsCheck.distanceKm ?? 15) * 80),
            requiresManualQuote: false,
            routeNotResolved: false,
            isOutsideZone: false,
            zoneStatus: "local",
            zoneSource: "gps",
            ...(isAdmin
              ? {
                  source: "local",
                  breakdown: computeViaticosFormulaBreakdown({
                    oneWayKm: gpsCheck.distanceKm ?? 15,
                    roundTripTollPerVehicle: 0,
                    tollBooths: [],
                    source: "local",
                    displayName: destination || "Zona Local GPS",
                    params: { vehicleCount: vehicleCountOverride },
                  }),
                }
              : {}),
          });
        }
        // Coordenadas GPS foráneas (> 25 km): calcular ruta real desde las coordenadas ignorando texto libre
        const gpsResult = await calculateViaticos(gpsCheck.resolvedUrl, vehicle, {
          vehicleCountOverride,
        });
        const gpsZone = resolveZoneClassification({
          distanceKm: !gpsResult.routeNotResolved ? gpsResult.distanceKm : gpsCheck.distanceKm,
          viaticosAmount: gpsResult.viaticosAmount,
          requiresManualQuote: gpsResult.requiresManualQuote,
          explicitIsOutsideZone: true,
        });
        const isLocalGps = gpsZone.status === "local";
        return NextResponse.json({
          viaticosAmount: isLocalGps ? 0 : roundTo100(gpsResult.viaticosAmount),
          tollCost: isLocalGps ? 0 : gpsResult.tollCost,
          fuelCost: isLocalGps ? 0 : gpsResult.fuelCost,
          distanceKm: gpsResult.distanceKm,
          durationSec: gpsResult.durationSec,
          requiresManualQuote: gpsResult.requiresManualQuote,
          routeNotResolved: false,
          isOutsideZone: gpsZone.status === "foraneo",
          zoneStatus: gpsZone.status,
          zoneSource: "gps",
          ...(isAdmin ? { source: gpsResult.source, breakdown: gpsResult.breakdown } : {}),
        });
      }
    }

    // Sin coordenadas GPS disponibles: regla de zona local por municipio
    if (destination && isLocalCity(destination)) {
      return NextResponse.json({
        viaticosAmount: 0,
        tollCost: 0,
        fuelCost: 0,
        distanceKm: 15,
        durationSec: 1200,
        requiresManualQuote: false,
        routeNotResolved: false,
        isOutsideZone: false,
        zoneStatus: "local",
        zoneSource: "municipality",
        ...(isAdmin
          ? {
              source: "local",
              breakdown: computeViaticosFormulaBreakdown({
                oneWayKm: 15,
                roundTripTollPerVehicle: 0,
                tollBooths: [],
                source: "local",
                displayName: destination,
                params: { vehicleCount: vehicleCountOverride },
              }),
            }
          : {}),
      });
    }

    const result = await calculateViaticos(destination || candidateUrl, vehicle, {
      vehicleCountOverride,
    });
    const routeZone = resolveZoneClassification({
      city: destination,
      distanceKm: !result.routeNotResolved ? result.distanceKm : null,
      viaticosAmount: result.viaticosAmount,
      requiresManualQuote: result.requiresManualQuote,
    });
    const isWithinLocalGps = routeZone.status === "local";
    const finalAmount = isWithinLocalGps ? 0 : roundTo100(result.viaticosAmount);
    const isOutsideZone = routeZone.status === "foraneo";

    return NextResponse.json({
      viaticosAmount: finalAmount,
      tollCost: isWithinLocalGps ? 0 : result.tollCost,
      fuelCost: isWithinLocalGps ? 0 : result.fuelCost,
      distanceKm: result.distanceKm,
      durationSec: result.durationSec,
      requiresManualQuote: result.requiresManualQuote,
      routeNotResolved: false,
      isOutsideZone,
      zoneStatus: routeZone.status,
      zoneSource: "route",
      ...(isAdmin ? { source: result.source, breakdown: result.breakdown } : {}),
    });
  } catch (err) {
    console.warn("⚠️ Google Maps API calculation failed or not configured, falling back to static tabulator:", err);
    try {
      let parsedCity = "";
      let parsedState = "";
      if (destination.includes(",")) {
        const parts = destination.split(",");
        parsedCity = parts[0].trim();
        parsedState = parts[1]?.trim() || "";
      } else {
        parsedCity = destination.trim();
      }

      const config = await db.globalConfig.findUnique({ where: { id: "vendetta_config" } });
      const fallback = calcularViatcos(parsedCity, parsedState, config || undefined);

      const isManual =
        parsedCity.toLowerCase().includes("otro") ||
        parsedCity.toLowerCase().includes("manual") ||
        (fallback.amount === 0 && fallback.isOutsideZone);

      return NextResponse.json({
        viaticosAmount: fallback.amount,
        tollCost: 0,
        fuelCost: 0,
        distanceKm: 0,
        durationSec: 0,
        isFallback: true,
        isOutsideZone: fallback.isOutsideZone,
        label: fallback.label,
        description: fallback.description,
        requiresManualQuote: isManual,
      });
    } catch (fallbackErr) {
      console.error("Critical error in viaticos fallback:", fallbackErr);
      return NextResponse.json({ error: "Error calculando viáticos" }, { status: 500 });
    }
  }
}
