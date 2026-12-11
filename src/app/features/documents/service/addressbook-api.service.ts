import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { ConfigService } from '../../../core/config/config.service';
import { Counterparty } from '../model/counterparty.model';
import { CreateContactRequest } from '../../addressbook/api/addressbook-request.model';

type ContactResponse = Omit<Counterparty, 'type'> & {
  contactType: 'PERSON' | 'COMPANY';
};

@Injectable({
  providedIn: 'root',
})
export class AddressbookApiService {
  private readonly httpClient = inject(HttpClient);
  private readonly config = inject(ConfigService);
  private readonly baseUrl = `${this.config.addressbookApiUrl}/contacts`;

  searchCounterparties(pattern: string): Observable<Counterparty[]> {
    const params = new HttpParams().set('searchText', pattern);
    return this.httpClient
      .get<ContactResponse[]>(`${this.baseUrl}/search`, { params })
      .pipe(map((response) => response.map((contact) => this.mapContact(contact))));
  }

  createContact(request: CreateContactRequest): Observable<Counterparty> {
    return this.httpClient
      .post<ContactResponse>(`${this.baseUrl}`, request)
      .pipe(
        map((response) => this.mapContact(response))
      );
  }

  private mapContact(response: ContactResponse): Counterparty {
    const { contactType, ...contact } = response;
    return {
      ...contact,
      type: contactType,
    } as Counterparty;
  }
}