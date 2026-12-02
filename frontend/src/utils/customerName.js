/**
 * Shared helpers for computing and extracting customer full name and individual name parts.
 */

/**
 * Joins non-empty name parts into a single space-separated full name.
 */
export const buildFullName = (firstName, middleName, lastName, secondLastName) =>
  [firstName, middleName, lastName, secondLastName]
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .join(' ');

/**
 * Splits a full name into first, middle, last, and second last name parts when
 * explicit name fields are absent on a legacy customer record.
 */
export const splitFullNameFallback = (fullName) => {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { firstName: '', middleName: '', lastName: '', secondLastName: '' };
  }
  if (parts.length === 1) {
    return { firstName: parts[0], middleName: '', lastName: '', secondLastName: '' };
  }
  if (parts.length === 2) {
    return { firstName: parts[0], middleName: '', lastName: parts[1], secondLastName: '' };
  }
  if (parts.length === 3) {
    return { firstName: parts[0], middleName: parts[1], lastName: parts[2], secondLastName: '' };
  }
  return {
    firstName: parts[0],
    middleName: parts[1],
    lastName: parts[2],
    secondLastName: parts.slice(3).join(' '),
  };
};

/**
 * Resolves individual name parts and display full name from a Frappe Customer object.
 */
export const resolveCustomerNameParts = (customer) => {
  if (!customer) {
    return {
      firstName: '',
      middleName: '',
      lastName: '',
      secondLastName: '',
      fullName: '',
    };
  }
  const custId = customer.custom_customer_id || customer.customer_id || customer.name || '';
  const hasExplicitParts = Boolean(
    customer.custom_first_name ||
    customer.custom_middle_name ||
    customer.custom_last_name ||
    customer.custom_second_last_name_family_name
  );
  const rawFullName = customer.custom_full_name || customer.customer_name || '';

  if (hasExplicitParts) {
    const firstName = customer.custom_first_name || '';
    const middleName = customer.custom_middle_name || '';
    const lastName = customer.custom_last_name || '';
    const secondLastName = customer.custom_second_last_name_family_name || '';
    return {
      firstName,
      middleName,
      lastName,
      secondLastName,
      fullName: rawFullName || buildFullName(firstName, middleName, lastName, secondLastName),
    };
  }

  if (rawFullName && rawFullName !== custId) {
    const split = splitFullNameFallback(rawFullName);
    return { ...split, fullName: rawFullName };
  }

  return {
    firstName: '',
    middleName: '',
    lastName: '',
    secondLastName: '',
    fullName: rawFullName || custId || '',
  };
};
