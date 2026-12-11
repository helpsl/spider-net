/**
 * The gases in the bodies' air (Bodies.ts's Atmosphere), with what makes
 * them scatter and absorb light (Atmosphere.ts's OpticsOf), at the three
 * wavelengths the colours stand for (Atmosphere.Wavelengths: 680, 550 and
 * 440 nm). Measured values, each with its source.
 *
 * Refractivity is n − 1 at 0 °C and 101 325 Pa (Loschmidt's number
 * density), from each gas's dispersion fit (rescaled to 0 °C as an ideal gas
 * where the fit was made warmer). The King factor corrects Rayleigh
 * scattering for the molecule not being a sphere (its depolarisation).
 */

/** The molar gas constant, J/(mol K). */
export const MolarGasConstant = 8.314462618;
/** Boltzmann's constant, J/K. */
export const Boltzmann = 1.380649e-23;
/** Loschmidt's number: molecules per cubic metre of an ideal gas at 0 °C and 101 325 Pa. */
export const Loschmidt = 2.6867811e25;

/** A gas's optical and bulk properties. */
export interface GasProperties {
  /** Molar mass, kg/mol. */
  readonly molarMass: number;
  /** n − 1 at 0 °C and 101 325 Pa, at 680, 550 and 440 nm. */
  readonly refractivity: readonly [number, number, number];
  /** King correction factor (6 + 3δ) / (6 − 7δ), δ the depolarisation ratio. */
  readonly kingFactor: number;
  /** Absorption cross-section per molecule, m², averaged over each colour's band (none if left out). */
  readonly absorption?: readonly [number, number, number];
}

/**
 * Methane's absorption, from Karkoschka 1994 (Icarus 111, 174), in
 * km-amagat⁻¹, averaged over 600–700, 500–600 and 400–500 nm as the
 * transmission through one km-amagat (k_eff = −ln⟨e^(−k)⟩: its strong lines
 * saturate, so a plain mean overstates it): 0.084, 0.0175, 0.0021. A
 * km-amagat is Loschmidt's number times a kilometre, per square metre.
 */
const MethaneAbsorption = [0.084, 0.0175, 0.0021].map((k) => k / (Loschmidt * 1000)) as [number, number, number];

/**
 * Ozone's absorption cross-section per molecule, m², at 680, 550 and
 * 440 nm (the Chappuis band: it takes orange and green, and leaves blue):
 * the Bremen reference spectra at 233 K (Gorshelev et al. 2014, Atmos.
 * Meas. Tech. 7, 609) averaged over the 10 nm from each, as tabled in
 * Bruneton's 2017 atmosphere (demo.cc). What keeps the sky overhead blue
 * at dusk, and twilight as dim as it is.
 */
export const OzoneAbsorption: readonly [number, number, number] = [1.209e-25, 3.500e-25, 1.582e-26];
/** Molecules in a square metre of a column of one Dobson unit. */
export const DobsonUnit = 2.687e20;

export const Gases = {
  /** Peck & Khanna 1966 (JOSA 56, 1059); King factor Bates 1984. */
  N2: { molarMass: 0.028013, refractivity: [297.2e-6, 299.1e-6, 302.2e-6], kingFactor: 1.035 },
  /** Zhang et al. 2008 (Appl. Opt. 47, 3143); King factor Bates 1984. */
  O2: { molarMass: 0.031999, refractivity: [269.1e-6, 271.3e-6, 275.2e-6], kingFactor: 1.10 },
  /** Peck & Fisher 1964 (JOSA 54, 1362); a monatomic gas, a sphere: King factor 1. */
  Ar: { molarMass: 0.039948, refractivity: [280.6e-6, 282.3e-6, 285.2e-6], kingFactor: 1 },
  /** Bideau-Mehu et al. 1973 (Opt. Commun. 9, 432); King factor Bates 1984. */
  CO2: { molarMass: 0.044010, refractivity: [446.6e-6, 450.2e-6, 455.9e-6], kingFactor: 1.15 },
  /** Peck & Hung 1977 (JOSA 67, 1550); King factor 1, as radiative transfer codes take it (no measurement found). */
  H2: { molarMass: 0.002016, refractivity: [138.0e-6, 139.3e-6, 141.3e-6], kingFactor: 1 },
  /** Mansfield & Peck 1969 (JOSA 59, 199); monatomic: King factor 1. */
  He: { molarMass: 0.004003, refractivity: [34.85e-6, 34.95e-6, 35.10e-6], kingFactor: 1 },
  /** He et al. 2021 (ACP 21, 14927); depolarisation 0.0002: King factor 1. Absorption: MethaneAbsorption. */
  CH4: { molarMass: 0.016043, refractivity: [441.1e-6, 445.1e-6, 451.9e-6], kingFactor: 1, absorption: MethaneAbsorption },
  /** At the sodium D line only (686 × 10⁻⁶; no visible dispersion fit found), taken for all three; King factor 1 (not found). */
  SO2: { molarMass: 0.064066, refractivity: [686e-6, 686e-6, 686e-6], kingFactor: 1 },
} as const satisfies Record<string, GasProperties>;

export type Gas = keyof typeof Gases;
