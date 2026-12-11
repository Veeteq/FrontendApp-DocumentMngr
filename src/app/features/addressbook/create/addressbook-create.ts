import { afterNextRender, Component, ElementRef, HostListener, inject, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { ToastService } from '../../common/toast/toast.service';
import { Counterparty } from '../../documents/model/counterparty.model';
import { AddressbookApiService } from '../../documents/service/addressbook-api.service';
import { mapContactDraftToRequest } from '../api/addressbook-request.mapper';
import { ContactDraft, createContactDraft } from '../model/addressbook-draft.model';
import { AddressBookType } from '../model/addressbook-type.model';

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

  readonly closed = output<void>();
  readonly created = output<Counterparty>();

  readonly submitting = signal(false);
  readonly draft = signal<ContactDraft>(createContactDraft());
  readonly tagsInput = signal('');
  readonly errors = signal<ValidationErrors>({});

  readonly companyNameInput = viewChild<ElementRef<HTMLInputElement>>('companyNameInput');
  readonly firstNameInput = viewChild<ElementRef<HTMLInputElement>>('firstNameInput');
  readonly dialog = viewChild.required<ElementRef<HTMLElement>>('dialog');

  constructor() {
    afterNextRender(() => this.companyNameInput()?.nativeElement.focus());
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
    this.closed.emit();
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
      (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden',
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
}
