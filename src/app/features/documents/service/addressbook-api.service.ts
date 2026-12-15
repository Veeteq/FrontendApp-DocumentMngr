import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { ConfigService } from '../../../core/config/config.service';
import { Counterparty } from '../model/counterparty.model';
import { CreateContactRequest } from '../../addressbook/api/addressbook-request.model';
import { PostalCodeResponse } from '../../addressbook/model/postal-code.model';

type ContactResponse = Omit<Counterparty, 'type'> & {
  contactType: 'PERSON' | 'COMPANY';
};

@Injectable({
  providedIn: 'root',
})
export class AddressbookApiService {
  private readonly httpClient = inject(HttpClient);
  private readonly config = inject(ConfigService);
  private readonly baseUrl = `${this.config.addressbookApiUrl}`;
  private readonly postalCodesUrl = `${this.config.postalCodesApiUrl}`;

  searchCounterparties(pattern: string): Observable<Counterparty[]> {
    const url = `${this.baseUrl}/contacts/search`;
    const params = new HttpParams().set('searchText', pattern);
    return this.httpClient
      .get<ContactResponse[]>(url, { params })
      .pipe(map((response) => response.map((contact) => this.mapContact(contact))));
  }

  createContact(request: CreateContactRequest): Observable<Counterparty> {
    const url = `${this.baseUrl}/contacts`;
    return this.httpClient
      .post<ContactResponse>(url, request)
      .pipe(
        map((response) => this.mapContact(response))
      );
  }

  searchByPostalCode(postalCode: string): Observable<PostalCodeResponse> {
    const url = `${this.postalCodesUrl}/${encodeURIComponent(postalCode)}`;
    return this.httpClient.get<PostalCodeResponse>(url);
  }

  private mapContact(response: ContactResponse): Counterparty {
    const { contactType, ...contact } = response;
    return {
      ...contact,
      type: contactType,
    } as Counterparty;
  }
}