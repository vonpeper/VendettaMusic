import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  buildEvolutionSendPayload,
  findEvolutionInstance,
  resolveEvolutionConfig,
  shouldRetryEvolutionWithoutPreview,
} from "./notifications/evolution-config"

describe("Configuración y resiliencia de Evolution API (evolution-config.ts)", () => {
  it("resuelve URL, apiKey e instancia desde DB con fallback a variables de entorno y normaliza espacios", () => {
    const fromEnv = resolveEvolutionConfig(
      { evolutionUrl: null, evolutionApiKey: "", evolutionInstance: null },
      {
        EVOLUTION_BASE_URL: " ev.prosuite.pro/ ",
        EVOLUTION_API_KEY: " secret-key ",
        EVOLUTION_INSTANCE_NAME: " vendetta_prod ",
      }
    )

    assert.equal(fromEnv.baseUrl, "https://ev.prosuite.pro")
    assert.equal(fromEnv.apiKey, "secret-key")
    assert.equal(fromEnv.instance, "vendetta_prod")

    const fromDb = resolveEvolutionConfig(
      {
        evolutionUrl: "https://ev.prosuite.pro/",
        evolutionApiKey: "db-key",
        evolutionInstance: "vendetta_admin",
      },
      { EVOLUTION_BASE_URL: "https://ignored.local" }
    )

    assert.equal(fromDb.baseUrl, "https://ev.prosuite.pro")
    assert.equal(fromDb.apiKey, "db-key")
    assert.equal(fromDb.instance, "vendetta_admin")
  })

  it("localiza instancias tanto en formato v2 (name) como v1/anidado (instanceName)", () => {
    const list = [
      { instance: { instanceName: "otra", state: "open" } },
      { name: "vendetta_admin", connectionStatus: "open" },
    ]
    assert.equal(findEvolutionInstance(list, "vendetta_admin")?.connectionStatus, "open")
    assert.equal(findEvolutionInstance(list, "OTRA")?.instance?.state, "open")
  })

  it("permite fallback sin linkPreview solo ante timeout/5xx y nunca ante 401/403/404", () => {
    assert.equal(shouldRetryEvolutionWithoutPreview(null, true), true)
    assert.equal(shouldRetryEvolutionWithoutPreview(502, false), true)
    assert.equal(shouldRetryEvolutionWithoutPreview(400, false), false)
    assert.equal(shouldRetryEvolutionWithoutPreview(401, false), false)
    assert.equal(shouldRetryEvolutionWithoutPreview(403, false), false)
    assert.equal(shouldRetryEvolutionWithoutPreview(404, false), false)

    const payload = buildEvolutionSendPayload({
      cleanNumber: "5217222417045",
      message: "Hola",
      linkPreview: false,
    })
    assert.equal(payload.number, "5217222417045@s.whatsapp.net")
    assert.ok("linkPreview" in payload)
    if ("linkPreview" in payload) {
      assert.equal(payload.linkPreview, false)
    }
  })
})
