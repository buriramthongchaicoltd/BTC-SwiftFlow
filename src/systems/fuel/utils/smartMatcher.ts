/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Utility for Smart Fuzzy Matching and Intelligent Entity Resolution
 * for Master Data (Tanks, Vehicles, Drivers, Projects, Merchants).
 */

/**
 * Normalizes entity names by stripping Thai company prefixes/suffixes,
 * honorifics, spaces, dashes, slashes, dots, and special punctuation.
 */
export function normalizeEntityName(name: string): string {
  if (!name) return "";
  let str = String(name).trim().toLowerCase();

  // 1. Remove Thai & English corporate prefixes / suffixes
  str = str.replace(/^(บริษัท|บจก\.|บจก|หจก\.|หจก|ห้างหุ้นส่วนจำกัด|บมจ\.|บมจ|inc\.|ltd\.|corp\.|co\.,?\s*ltd\.?)\s*/gi, "");
  str = str.replace(/\s*(จำกัด\(มหาชน\)|จำกัด|มหาชน|co\.,?\s*ltd\.?|ltd\.?|inc\.?)$/gi, "");

  // 2. Remove personal titles/honorifics
  str = str.replace(/^(นาย|นาง|นางสาว|คุณ|ช่าง|พนักงาน|ด\.ช\.|ด\.ญ\.)\s*/gi, "");

  // 3. Remove common repetitive operational prefix words when matching base code/name
  // (e.g., "รถ", "เครื่องจักร" for vehicles, "โครงการ", "ไซต์งาน" for projects)
  // Keep them if removing them leaves empty string
  const vehicleClean = str.replace(/^(รถยนต์|รถบรรทุก|รถ|เครื่องจักร)\s*/gi, "");
  if (vehicleClean.length >= 2) str = vehicleClean;

  const projClean = str.replace(/^(โครงการ|ไซต์งาน|แคมป์|แคมป์งาน)\s*/gi, "");
  if (projClean.length >= 2) str = projClean;

  // 4. Remove all punctuation, whitespace, dashes, slashes, brackets, dots
  // Keeps Thai characters (ก-๙), English letters (a-z), digits (0-9)
  const alphaNumericOnly = str.replace(/[^ก-๙a-z0-9]/gi, "");

  return alphaNumericOnly || String(name).trim().toLowerCase().replace(/[^ก-๙a-z0-9]/gi, "");
}

/**
 * Calculates string similarity score (0.0 to 1.0) using normalized comparison,
 * substring containment, and bigram Dice coefficient.
 */
export function computeSimilarityScore(raw1: string, raw2: string): number {
  if (!raw1 || !raw2) return 0.0;
  const str1 = String(raw1).trim();
  const str2 = String(raw2).trim();

  if (str1 === str2) return 1.0;
  if (str1.toLowerCase() === str2.toLowerCase()) return 0.99;

  const n1 = normalizeEntityName(str1);
  const n2 = normalizeEntityName(str2);

  if (!n1 || !n2) return 0.0;
  if (n1 === n2) return 0.95;

  // Substring / inclusion matching for longer entity names
  if (n1.length >= 3 && n2.length >= 3) {
    if (n1.includes(n2) || n2.includes(n1)) {
      const minLen = Math.min(n1.length, n2.length);
      const maxLen = Math.max(n1.length, n2.length);
      const ratio = minLen / maxLen;
      return 0.82 + 0.15 * ratio;
    }
  }

  // Bigram Dice's Coefficient for typos & spelling variations
  const getBigrams = (s: string) => {
    const bigrams = new Set<string>();
    for (let i = 0; i < s.length - 1; i++) {
      bigrams.add(s.substring(i, i + 2));
    }
    return bigrams;
  };

  const b1 = getBigrams(n1);
  const b2 = getBigrams(n2);
  if (b1.size === 0 || b2.size === 0) return 0.0;

  let intersection = 0;
  for (const bg of b1) {
    if (b2.has(bg)) intersection++;
  }

  const dice = (2.0 * intersection) / (b1.size + b2.size);
  return dice;
}

export interface SmartMatchResult<T> {
  match: T | null;
  score: number;
  canonicalName: string;
  matchedBy: "exact" | "normalized" | "fuzzy" | "none";
}

/**
 * Finds the best matching candidate from an array of Master Data items.
 */
export function findBestMasterMatch<T>(
  rawInput: string,
  candidates: T[],
  getNameFn: (item: T) => string,
  threshold = 0.72
): SmartMatchResult<T> {
  if (!rawInput || !rawInput.trim() || candidates.length === 0) {
    return { match: null, score: 0, canonicalName: "", matchedBy: "none" };
  }

  const cleanInput = rawInput.trim();
  const lowerInput = cleanInput.toLowerCase();
  const normInput = normalizeEntityName(cleanInput);

  let bestCandidate: T | null = null;
  let bestScore = 0;
  let bestMatchedBy: "exact" | "normalized" | "fuzzy" | "none" = "none";
  let bestCanonicalName = "";

  for (const candidate of candidates) {
    const candName = getNameFn(candidate);
    if (!candName || !candName.trim()) continue;

    const cleanCandName = candName.trim();
    const lowerCand = cleanCandName.toLowerCase();
    const normCand = normalizeEntityName(cleanCandName);

    // 1. Exact match
    if (cleanInput === cleanCandName) {
      return { match: candidate, score: 1.0, canonicalName: cleanCandName, matchedBy: "exact" };
    }

    // 2. Case-insensitive match
    if (lowerInput === lowerCand) {
      return { match: candidate, score: 0.99, canonicalName: cleanCandName, matchedBy: "exact" };
    }

    // 3. Normalized match (ignoring spaces, dashes, corporate prefixes)
    if (normInput === normCand && normInput.length > 0) {
      if (0.95 > bestScore) {
        bestCandidate = candidate;
        bestScore = 0.95;
        bestMatchedBy = "normalized";
        bestCanonicalName = cleanCandName;
      }
      continue;
    }

    // 4. Fuzzy similarity score
    const score = computeSimilarityScore(cleanInput, cleanCandName);
    if (score > bestScore) {
      bestCandidate = candidate;
      bestScore = score;
      bestMatchedBy = score >= 0.85 ? "normalized" : "fuzzy";
      bestCanonicalName = cleanCandName;
    }
  }

  if (bestScore >= threshold && bestCandidate) {
    return {
      match: bestCandidate,
      score: bestScore,
      canonicalName: bestCanonicalName,
      matchedBy: bestMatchedBy,
    };
  }

  return { match: null, score: bestScore, canonicalName: "", matchedBy: "none" };
}

export interface EntityMappingDetail {
  rawInput: string;
  canonicalName: string;
  isNew: boolean;
  score: number;
  matchedBy: "exact" | "normalized" | "fuzzy" | "none" | "new";
  reason?: string;
}

/**
 * Smart consolidation of raw strings from CSV import.
 * - Matches against existing DB Master Data with fuzzy tolerance.
 * - Deduplicates new entities within the imported CSV batch.
 */
export function smartConsolidateEntities<T>(
  rawInputs: (string | undefined)[],
  existingMasterList: T[],
  getNameFn: (item: T) => string,
  threshold = 0.72
): {
  mappings: EntityMappingDetail[];
  canonicalMap: Map<string, string>; // rawInput -> canonicalName
  newEntitiesToRegister: string[];
} {
  const mappings: EntityMappingDetail[] = [];
  const canonicalMap = new Map<string, string>();
  const newEntitiesToRegister: string[] = [];

  // Filter out empty raw inputs
  const uniqueRawInputs = Array.from(
    new Set(rawInputs.filter((r): r is string => Boolean(r && String(r).trim())))
  ).map((r) => r.trim());

  for (const rawInput of uniqueRawInputs) {
    // 1. Check against existing DB Master Data
    const dbMatch = findBestMasterMatch(rawInput, existingMasterList, getNameFn, threshold);

    if (dbMatch.match && dbMatch.canonicalName) {
      canonicalMap.set(rawInput, dbMatch.canonicalName);
      mappings.push({
        rawInput,
        canonicalName: dbMatch.canonicalName,
        isNew: false,
        score: dbMatch.score,
        matchedBy: dbMatch.matchedBy,
        reason:
          dbMatch.matchedBy === "exact"
            ? "ตรงกับระบบหลัก"
            : `จับคู่ชื่อใกล้เคียง (${Math.round(dbMatch.score * 100)}%) ➔ "${dbMatch.canonicalName}"`,
      });
      continue;
    }

    // 2. Not in DB: Check if it fuzzy-matches an ALREADY identified NEW entity in this batch
    const batchMatch = findBestMasterMatch(
      rawInput,
      newEntitiesToRegister,
      (item) => item,
      threshold
    );

    if (batchMatch.match && batchMatch.canonicalName) {
      canonicalMap.set(rawInput, batchMatch.canonicalName);
      mappings.push({
        rawInput,
        canonicalName: batchMatch.canonicalName,
        isNew: true,
        score: batchMatch.score,
        matchedBy: batchMatch.matchedBy,
        reason: `รวมรายการใหม่กลุ่มเดียวกันใน CSV (${Math.round(batchMatch.score * 100)}%) ➔ "${batchMatch.canonicalName}"`,
      });
    } else {
      // 3. Completely new entity
      const cleanNewName = rawInput.trim();
      newEntitiesToRegister.push(cleanNewName);
      canonicalMap.set(rawInput, cleanNewName);
      mappings.push({
        rawInput,
        canonicalName: cleanNewName,
        isNew: true,
        score: 1.0,
        matchedBy: "new",
        reason: "รายการใหม่ (จะลงทะเบียนเข้าระบบหลัก)",
      });
    }
  }

  return {
    mappings,
    canonicalMap,
    newEntitiesToRegister,
  };
}
