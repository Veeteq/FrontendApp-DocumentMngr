import { afterNextRender, Component, computed, DestroyRef, ElementRef, HostListener, inject, output, signal, viewChild, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, distinctUntilChanged, finalize, of, Subject, switchMap, timer } from 'rxjs';
import { ToastService } from '../../common/toast/toast.service';
import { Counterparty } from '../../documents/model/counterparty.model';
import { AddressbookApiService } from '../../documents/service/addressbook-api.service';
import { mapContactDraftToRequest } from '../api/addressbook-request.mapper';
import { ContactDraft, createContactDraft } from '../model/addressbook-draft.model';
import { AddressBookType } from '../model/addressbook-type.model';
import { extractPostalCodeErrorCode, getPostalCodeErrorMessage } from '../model/postal-code-error.model';
import { PostalCodeResponse } from '../model/postal-code.model';

type ContactField =
  | 'companyName'
  | 'firstName'
  | 'lastName'
  | 'country'
  | 'city'
  | 'displayName';

type ValidationErrors = Partial<Record<ContactField, string>>;

@Component({
  selector: 'app-addressbook-create',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './addressbook-create.html',
  styleUrl: './addressbook-create.css',
})
export class AddressbookCreate {
  private readonly addressbookApi = inject(AddressbookApiService);
  private readonly toastService = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly closed = output<void>();
  readonly created = output<Counterparty>();

  readonly submitting = signal(false);
  readonly draft = signal<ContactDraft>(createContactDraft());
  readonly tagsInput = signal('');
  readonly errors = signal<ValidationErrors>({});
  readonly postalCodeData = signal<PostalCodeResponse | null>(null);
  readonly postalCodeLoading = signal(false);
  readonly postalCodeError = signal<string | null>(null);

  readonly companyNameInput = viewChild<ElementRef<HTMLInputElement>>('companyNameInput');
  readonly firstNameInput = viewChild<ElementRef<HTMLInputElement>>('firstNameInput');
  readonly dialog = viewChild.required<ElementRef<HTMLElement>>('dialog');
  readonly citySuggestionsList = viewChild<ElementRef<HTMLElement>>('citySuggestionsList');
  readonly streetSuggestionsList = viewChild<ElementRef<HTMLElement>>('streetSuggestionsList');

  private readonly postalCodeChanges = new Subject<string>();

  readonly activeCityIndex = signal(-1);
  readonly citySuggestionsOpen = signal(false);
  readonly citySuggestions = computed(() => {
    const response = this.postalCodeData();
    if (!response) return [];
    const city = this.draft().address.city.trim().toLowerCase();

    return response.cities.filter((c) => c.name.toLowerCase().includes(city));
  });

  readonly activeStreetIndex = signal(-1);
  readonly streetSuggestionsOpen = signal(false);
  readonly streetSuggestions = computed(() => {
    const response = this.postalCodeData();
    if (!response) return [];
    const city = this.draft().address.city.trim().toLowerCase();
    const street = this.draft().address.street.trim().toLowerCase();
    const selectedCity = response.cities.find((item) => item.name.toLowerCase() === city);
    if (!selectedCity) return [];

    return selectedCity.streets.filter((item) => item.toLowerCase().includes(street));
  });

  constructor() {
    afterNextRender(() => this.companyNameInput()?.nativeElement.focus());

    this.postalCodeChanges.pipe(
        distinctUntilChanged(),
        switchMap((postalCode) => {
          if (!postalCode) {
            this.postalCodeLoading.set(false);
            return of(null);
          }

          this.postalCodeLoading.set(true);

          return timer(300).pipe(
            switchMap(() =>
              this.addressbookApi.searchByPostalCode(postalCode).pipe(
                catchError((error) => {
                  const code = extractPostalCodeErrorCode(error);
                  this.postalCodeError.set(getPostalCodeErrorMessage(code))
                  return of(null);
                }),
              )
            )
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        this.postalCodeData.set(response);
        this.postalCodeLoading.set(false);
      });
  }

  selectType(type: AddressBookType): void {
    this.draft.update((current) => ({
      ...current,
      type,
    }));
    this.errors.set({});
    setTimeout(() => {
      if (type === 'COMPANY') {
        this.companyNameInput()?.nativeElement.focus();
      } else {
        this.firstNameInput()?.nativeElement.focus();
      }
    });
  }

  addTag(): void {
    const newTags = this.tagsInput()
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);

    if (newTags.length === 0) return;

    this.draft.update((d) => {
      const tags = [...d.tags];
      for (const tag of newTags) {
        const exists = tags.some((existing) => existing.toLowerCase() === tag.toLowerCase());
        if (!exists) tags.push(tag);
      }
      return { ...d, tags };
    });

    this.tagsInput.set('');
  }

  removeTag(tag: string): void {
    this.draft.update((d) => ({ ...d, tags: d.tags.filter((t) => t !== tag) }));
  }

  onTagKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addTag();
    }

    if (event.key === 'Backspace' && !this.tagsInput() && this.draft().tags.length > 0) {
      this.draft.update((d) => ({ ...d, tags: d.tags.slice(0, -1) }));
    }
  }

  close(): void {
    if (this.submitting()) return;
    this.closed.emit();
  }

  validate(): boolean {
    const draft = this.draft();
    const errors: ValidationErrors = {};

    if (draft.displayName.trim().length < 2)
      errors.displayName = 'Display name must contain at least 2 characters.';
    if (draft.type === 'COMPANY') {
      if (draft.companyName.trim().length < 2)
        errors.companyName = 'Company name must contain at least 2 characters.';
    } else {
      if (draft.firstName.trim().length < 2)
        errors.firstName = 'First name must contain at least 2 characters.';
      if (draft.lastName.trim().length < 2)
        errors.lastName = 'Last name must contain at least 2 characters.';
    }

    const address = draft.address;
    const addressFields = ['country', 'city'] as const;
    const hasAddress = addressFields.some((field) => address[field].trim().length > 0);
    if (hasAddress) {
      for (const field of addressFields) {
        if (!address[field].trim())
          errors[field] = 'This field is required when providing an address.';
      }
    }

    this.errors.set(errors);
    return Object.keys(errors).length === 0;
  }

  submit(): void {
    if (this.submitting()) return;

    // Commit any tag currently being typed.
    this.addTag();

    if (!this.validate()) return;

    const request = mapContactDraftToRequest(this.draft());
    this.submitting.set(true);

    this.addressbookApi
      .createContact(request)
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (counterparty: Counterparty) => {
          this.toastService.success('Contact saved successfuly in address book.');
          this.created.emit(counterparty);
        },
        error: () => {
          this.toastService.error('Failed to save contact.');
        },
      });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.citySuggestionsOpen() || this.streetSuggestionsOpen()) {
      this.citySuggestionsOpen.set(false);
      this.activeCityIndex.set(-1);

      this.streetSuggestionsOpen.set(false);
      this.activeStreetIndex.set(-1);

      return;
    }

    this.close();
  }

  onDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const dialog = this.dialog().nativeElement;

    const focusableElements = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), ' +
          'select:not([disabled]), textarea:not([disabled]), ' +
          'a[href], [tabindex]:not([tabindex="-1"])',
      ),
    ).filter(
      (element) =>
        element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden',
    );

    if (focusableElements.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }

    const first = focusableElements[0];
    const last = focusableElements[focusableElements.length - 1];
    const activeElement = document.activeElement;

    if (event.shiftKey) {
      if (activeElement === first || !dialog.contains(activeElement)) {
        event.preventDefault();
        last.focus();
      }
    } else {
      if (activeElement === last || !dialog.contains(activeElement)) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  onCountryChange(country: string): void {
    this.postalCodeError.set(null);
    this.citySuggestionsOpen.set(false);
    this.streetSuggestionsOpen.set(false);
    this.draft.update((d) => ({ ...d, address: { ...d.address, country: country } }));

    this.postalCodeData.set(null);

    if (country === 'Polska') {
      this.onPostalCodeChange(this.draft().address.postalCode);
    } else {
      this.postalCodeChanges.next('');
    }
  }

  onPostalCodeChange(postalCode: string): void {
    this.postalCodeError.set(null);
    this.citySuggestionsOpen.set(false);
    this.streetSuggestionsOpen.set(false);
    this.draft.update((d) => ({ ...d, address: { ...d.address, postalCode } }));
    this.postalCodeData.set(null);
    const country = this.draft().address.country.trim();
    if (country !== 'Polska') {
      this.postalCodeChanges.next('');
      return;
    }
    const trimmedPostalCode = postalCode.trim();
    if (!/^\d{2}-\d{3}$/.test(trimmedPostalCode)) {
      this.postalCodeChanges.next('');
      return;
    }
    this.postalCodeChanges.next(postalCode);
  }

  onCityChange(city: string): void {
    this.draft.update((d) => ({ ...d, address: { ...d.address, city } }));
    this.citySuggestionsOpen.set(true);
    this.activeCityIndex.set(-1);
  }

  selectCity(city: string): void {
    this.draft.update((d) => ({ ...d, address: { ...d.address, city, street: '' } }));
    this.citySuggestionsOpen.set(false);
    this.streetSuggestionsOpen.set(false);
    this.activeCityIndex.set(-1);
    this.activeStreetIndex.set(-1);
  }

  onStreetChange(street: string): void {
    this.draft.update((d) => ({ ...d, address: { ...d.address, street } }));
    this.streetSuggestionsOpen.set(true);
    this.activeStreetIndex.set(-1);
  }

  selectStreet(street: string): void {
    this.draft.update((d) => ({ ...d, address: { ...d.address, street } }));
    this.streetSuggestionsOpen.set(false);
    this.activeStreetIndex.set(-1);
  }

  onSuggestionsKeydown(event: KeyboardEvent, type: 'city' | 'street'): void {
    const isCity = type === 'city';
    const openSignal = isCity ? this.citySuggestionsOpen : this.streetSuggestionsOpen;
    const activeIndexSignal = isCity ? this.activeCityIndex : this.activeStreetIndex;
    const suggestions = isCity
      ? this.citySuggestions().map((item) => item.name)
      : this.streetSuggestions();

    if (event.key === 'Tab') {
      this.handleTabKey(event, isCity, openSignal, activeIndexSignal, suggestions);
      return;
    }

    if (!openSignal() || suggestions.length === 0) return;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        activeIndexSignal.update((index) => (index + 1) % suggestions.length);
        requestAnimationFrame(() => this.scrollToActiveSuggestion(type));
        break;
      case 'ArrowUp':
        event.preventDefault();
        activeIndexSignal.update((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
        requestAnimationFrame(() => this.scrollToActiveSuggestion(type));
        break;
      case 'Enter':
        if (activeIndexSignal() < 0 || activeIndexSignal() >= suggestions.length) return;

        event.preventDefault();
        const selectedIndex = activeIndexSignal();
        const selectedSuggestion = suggestions[selectedIndex];
        if (isCity) {
          this.selectCity(selectedSuggestion);
        } else {
          this.selectStreet(selectedSuggestion);
        }
        activeIndexSignal.set(-1);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        openSignal.set(false);
        activeIndexSignal.set(-1);
        break;
    }
  }

  private scrollToActiveSuggestion(field: 'city' | 'street'): void {
    const list =
      field === 'city'
        ? this.citySuggestionsList()?.nativeElement
        : this.streetSuggestionsList()?.nativeElement;
    const index = field === 'city' ? this.activeCityIndex() : this.activeStreetIndex();

    if (!list || index < 0) return;

    const item = list.children.item(index) as HTMLElement | null;

    item?.scrollIntoView({
      behavior: 'instant',
      block: 'nearest',
    });
  }

  private handleTabKey(
    event: KeyboardEvent,
    isCity: boolean,
    open: WritableSignal<boolean>,
    activeIndexSignal: WritableSignal<number>,
    suggestions: string[],
  ): void {
    if (!event.shiftKey && open() && activeIndexSignal() >= 0) {
      const selected = suggestions[activeIndexSignal()];
      if (selected !== undefined) {
        if (isCity) {
          this.selectCity(selected);
        } else {
          this.selectStreet(selected);
        }
      }
    }
    open.set(false);
    activeIndexSignal.set(-1);
  }
}