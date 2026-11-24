export type CrnUniquenessScope = 'tenant' | 'scheme' | 'provider_account' | 'global';
export type CrnLeadingZeroHandling = 'preserve' | 'forbid' | 'require';

export interface LotCrnInput {
  tenantId: string;
  schemeId: string;
  registrationNo: string;
  lotNumber: string;
}

/** Stable integration boundary used by the scheme API. */
export interface LotCrn {
  readonly profileId?: string;
  readonly uniquenessScope?: CrnUniquenessScope;
  generate(input: LotCrnInput): string;
}

/** Versioned provider constraints. Profile IDs are immutable after issuance. */
export interface CrnProviderProfile {
  id: string;
  minLength: number;
  maxLength: number;
  allowedCharacters: string;
  prefix: string;
  checkDigitAlgorithm: string;
  uniquenessScope: CrnUniquenessScope;
  leadingZeroHandling: CrnLeadingZeroHandling;
}

export interface CrnBodyBuilder {
  build(input: LotCrnInput): string;
}

export interface CrnCheckDigitAlgorithm {
  readonly id: string;
  calculate(value: string): string;
}

export class CrnGenerationError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'CrnGenerationError';
  }
}

const noCheckDigit: CrnCheckDigitAlgorithm = { id: 'none', calculate: () => '' };
const pocLuhnCheckDigit: CrnCheckDigitAlgorithm = {
  id: 'luhn-poc-v1',
  calculate: (value) => {
    if (!/^\d+$/.test(value)) throw new CrnGenerationError('CRN_CHECK_DIGIT_INPUT', 'POC Luhn input must be numeric');
    const sum = Array.from(value).reverse().reduce((total, digit, index) => {
      const weighted = Number(digit) * (index % 2 === 0 ? 2 : 1);
      return total + (weighted > 9 ? weighted - 9 : weighted);
    }, 0);
    return String((10 - (sum % 10)) % 10);
  },
};
const builtInAlgorithms = new Map([
  [noCheckDigit.id, noCheckDigit],
  [pocLuhnCheckDigit.id, pocLuhnCheckDigit],
]);

export class ProfiledLotCrn implements LotCrn {
  readonly profileId: string;
  readonly uniquenessScope: CrnUniquenessScope;
  private readonly allowedCharacters: ReadonlySet<string>;
  private readonly algorithm: CrnCheckDigitAlgorithm;

  constructor(
    private readonly profile: CrnProviderProfile,
    private readonly bodyBuilder: CrnBodyBuilder,
    algorithms: ReadonlyMap<string, CrnCheckDigitAlgorithm> = builtInAlgorithms,
  ) {
    validateProfile(profile);
    const algorithm = algorithms.get(profile.checkDigitAlgorithm);
    if (!algorithm) {
      throw new CrnGenerationError('CRN_ALGORITHM_UNAVAILABLE', `Check-digit algorithm ${profile.checkDigitAlgorithm} is not registered`);
    }
    this.algorithm = algorithm;
    this.allowedCharacters = new Set(profile.allowedCharacters);
    this.profileId = profile.id;
    this.uniquenessScope = profile.uniquenessScope;
  }

  generate(input: LotCrnInput): string {
    const body = this.bodyBuilder.build(input);
    const withoutCheckDigit = this.profile.prefix + body;
    const reference = withoutCheckDigit + this.algorithm.calculate(withoutCheckDigit);
    if (reference.length < this.profile.minLength || reference.length > this.profile.maxLength) {
      throw new CrnGenerationError('CRN_LENGTH', `Generated reference length must be between ${this.profile.minLength} and ${this.profile.maxLength}`);
    }
    if (Array.from(reference).some((character) => !this.allowedCharacters.has(character))) {
      throw new CrnGenerationError('CRN_CHARACTERS', 'Generated reference contains a character not allowed by the selected profile');
    }
    if (this.profile.leadingZeroHandling === 'forbid' && reference.startsWith('0')) {
      throw new CrnGenerationError('CRN_LEADING_ZERO', 'Selected profile forbids a leading zero');
    }
    if (this.profile.leadingZeroHandling === 'require' && !reference.startsWith('0')) {
      throw new CrnGenerationError('CRN_LEADING_ZERO', 'Selected profile requires a leading zero');
    }
    return reference;
  }
}

function validateProfile(profile: CrnProviderProfile): void {
  if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(profile.id)) {
    throw new CrnGenerationError('CRN_PROFILE_ID', 'Profile ID must be a stable, versioned identifier');
  }
  if (!Number.isSafeInteger(profile.minLength) || !Number.isSafeInteger(profile.maxLength) ||
      profile.minLength < 1 || profile.maxLength < profile.minLength) {
    throw new CrnGenerationError('CRN_PROFILE_LENGTH', 'Profile length bounds are invalid');
  }
  if (!profile.allowedCharacters || new Set(profile.allowedCharacters).size !== profile.allowedCharacters.length) {
    throw new CrnGenerationError('CRN_PROFILE_CHARACTERS', 'Allowed characters must be a non-empty set without duplicates');
  }
  if (Array.from(profile.prefix).some((character) => !profile.allowedCharacters.includes(character))) {
    throw new CrnGenerationError('CRN_PROFILE_PREFIX', 'Profile prefix contains a disallowed character');
  }
}

export const NUMERIC_LUHN_POC_PROFILE: CrnProviderProfile = {
  id: 'numeric-luhn-poc-v1',
  minLength: 6,
  maxLength: 55,
  allowedCharacters: '0123456789',
  prefix: '',
  checkDigitAlgorithm: 'luhn-poc-v1',
  uniquenessScope: 'tenant',
  leadingZeroHandling: 'preserve',
};

const numericPocBody: CrnBodyBuilder = {
  build: ({ registrationNo, lotNumber }) => {
    const digits = /^(?:[A-Za-z]+\s*)?(\d+)$/.exec(registrationNo)?.[1];
    if (!digits || !/^\d{1,4}$/.test(lotNumber)) {
      throw new CrnGenerationError('CRN_FORMAT', 'The numeric POC profile requires a numeric registration and a lot number of up to four digits');
    }
    return digits + lotNumber.padStart(4, '0');
  },
};

export function createNumericPocLotCrn(): LotCrn {
  return new ProfiledLotCrn(NUMERIC_LUHN_POC_PROFILE, numericPocBody);
}

/** Existing POC function retained for source and output compatibility. */
export function numericPocCrn(registrationDigits: string, lotNumber: string): string {
  return createNumericPocLotCrn().generate({ tenantId: '', schemeId: '', registrationNo: registrationDigits, lotNumber });
}
