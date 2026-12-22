// A complete synthetic Concurrent response, independent of today's date.
export function completeBiannualValues(overrides = {}) {
  return {
    visitDate: '2026-11-20', state: 'Bihar', stateCode: '10', district: 'Patna', districtCode: '028',
    block: 'Danapur', blockCode: '0123', village: 'V1', villageCode: '45', clusterCode: '3', structureCode: '01',
    householdNumber: '9', placeOfResidence: 'Rural', hhHeadReligion: 'Hindu', hhHeadReligionOther: '', hhHeadCaste: 'OBC',
    primaryCaregiver: 'Mother', careGiverInterview: 'Yes', caregiverName: 'SITA DEVI', caregiversex: 'Female',
    caregiverAge: '30', caregiverEducation: 'No formal education', childName: 'RAM', childSex: 'Male',
    childDob: '2025-11-20', childAgeMonths: 12, childBirthOrder: '1', childRegisteredPoshanTracker: 'Yes',
    childAgeAppropriateImmunization: 'Yes', childIllnessPast2Weeks: 'No', childIllnessType: '',
    childBreastfeed: 'Yes', childBreastfeedFirstTime: 'On the day of birth', noOfHours: '0', noOfMins: '30',
    firstMilk: 'Yes', otherThanMilk: 'No', otherThanMilkGiven: [], otherThanMilkGivenReason: [],
    stillBreastfeeding: 'Yes', reasonStoppedFeedingw: [], givingFluids: 'No',
    receivedThr: 'No', weightLastMonthAww: 'Yes', heightLastMonthAww: 'Yes', childUndernourished: 'No',
    vitA6Months: 'No', medicineWorm: 'No', iron6Months: 'No', homeVisitAww: '0', homeVisitAsha: '0',
    awwDiscussion: [], awwCounsel: [], ashaInform: [], ashaUsedtoInform: [], medicineConsumed: [],
    current_wt: '9.5', currentHt: '75', positionHtMeasured: 'Lying down', presentBilateralOedema: 'No',
    nutritionalCategory: 'Normal', samIdentifiedByAww: '', mamIdentifiedByAww: '', childEnrollCmam: '',
    primaryCaregiver_other: '', caregiversex_other: '', childSex_other: '',
    latitude: '25.61', longitude: '85.14', // a real GPS fix: a request without one is rejected
    ...overrides,
  };
}
