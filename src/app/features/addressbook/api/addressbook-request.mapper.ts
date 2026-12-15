import { ContactDraft } from '../model/addressbook-draft.model';
import { CreateContactRequest, AddressRequest } from './addressbook-request.model';

export function mapContactDraftToRequest(draft: ContactDraft): CreateContactRequest {
  const address = mapAddress(draft);

  const common = {
    ...(address && { address }),
    ...(draft.displayName.trim() && {displayName: draft.displayName.trim()}),
    ...(draft.bankAccountNumber.trim() && {bankAccountNumber: draft.bankAccountNumber.trim()}),
    ...(draft.tags.length > 0 && {tags: [...draft.tags]})
  };

  if (draft.type === 'PERSON') {
    return {
      ...common,
      contactType: 'PERSON',
      firstName: draft.firstName.trim(),
      lastName: draft.lastName.trim()
    };
  }

  return {
    ...common,
    contactType: 'COMPANY',
    companyName: draft.companyName.trim(),
    ...(draft.taxId.trim() && {taxId: draft.taxId.trim()})
  };
}

function mapAddress(draft: ContactDraft): AddressRequest | undefined {
  const { country, postalCode, city, street } = draft.address;

  const address = {
    country: country.trim(),
    postcode: postalCode.trim(),
    city: city.trim(),
    street: street.trim()
  };

  const hasAddress = Object.values(address).some(value => value.length > 0);
  return hasAddress ? address : undefined;
}