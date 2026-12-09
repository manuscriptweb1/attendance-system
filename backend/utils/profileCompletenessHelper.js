/**
 * Checks whether an employee's profile has all required details for ID card issuance
 * and full HR profile completeness.
 */
function checkEmployeeProfileCompleteness(emp, { hasFacePhoto = false } = {}) {
  if (!emp) {
    return {
      isComplete: false,
      missingFields: ['Employee Record'],
    };
  }

  const missing = [];
  if (!String(emp.employee_id || '').trim()) missing.push('Employee ID');
  if (!String(emp.name || '').trim()) missing.push('Employee Name');
  if (!emp.department_id && !String(emp.department_name || emp.department || '').trim()) missing.push('Department');
  if (!String(emp.job_role || '').trim()) missing.push('Job Role');
  if (!String(emp.mobile || '').trim()) missing.push('Mobile Number');
  if (!String(emp.email || '').trim()) missing.push('Office Email');
  if (!emp.date_of_birth) missing.push('Date of Birth');

  const hasAddress = Boolean(String(emp.current_address || '').trim() || String(emp.permanent_address || '').trim());
  if (!hasAddress) missing.push('Address');

  const hasEmergency = Boolean(String(emp.emergency_contact_name || '').trim() && String(emp.emergency_contact_phone || '').trim());
  if (!hasEmergency) missing.push('Emergency Contact');

  const hasBank = Boolean(String(emp.bank_name || '').trim() && String(emp.account_number || '').trim() && String(emp.ifsc_code || '').trim());
  if (!hasBank) missing.push('Bank Details');

  const hasGovId = Boolean(String(emp.pan_card_number || '').trim() || String(emp.aadhar_card_number || '').trim());
  if (!hasGovId) missing.push('Government ID (PAN/Aadhaar)');

  const hasPhoto = Boolean(emp.photo_url || emp.profile_photo || hasFacePhoto);
  if (!hasPhoto) missing.push('Passport Photo');

  return {
    isComplete: missing.length === 0,
    missingFields: missing,
  };
}

module.exports = { checkEmployeeProfileCompleteness };
