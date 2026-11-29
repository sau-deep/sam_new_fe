export const CODE_WIDTHS = Object.freeze({
  district: 3, block: 6, village: 2, cluster: 2, structure: 2, household: 3,
});

export function padCode(value, width) {
  const code = String(value ?? '').trim();
  return code ? code.padStart(width, '0') : '';
}

export function buildChildId({ districtCode, blockCode, villageCode, clusterCode, structureCode, householdNumber } = {}) {
  const parts = [
    [districtCode, CODE_WIDTHS.district], [blockCode, CODE_WIDTHS.block],
    [villageCode, CODE_WIDTHS.village], [clusterCode, CODE_WIDTHS.cluster],
    [structureCode, CODE_WIDTHS.structure], [householdNumber, CODE_WIDTHS.household],
  ];
  const result = [];
  for (const [value, width] of parts) {
    const code = padCode(value, width);
    if (code.length !== width) return null;
    result.push(code);
  }
  return result.join('');
}
