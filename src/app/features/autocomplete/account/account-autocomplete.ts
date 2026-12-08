import { Component, DestroyRef, effect, inject, input, output, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { catchError, debounceTime, distinctUntilChanged, finalize, of, Subject, switchMap } from "rxjs";
import { Account } from "../../documents/model/account.model";
import { AccountApiService } from "../../documents/service/account-api.service";

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-account-autocomplete',
  imports: [FormsModule],
  templateUrl: './account-autocomplete.html',
  styleUrls: ['./account-autocomplete.css']
})
export class AccountAutocompleteComponent {
  private readonly accountApi = inject(AccountApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly value = input<Account | null>();
  readonly accountSelected = output<Account>();

  readonly searchText = signal('');
  readonly accounts = signal<Account[]>([]);
  readonly loading = signal(false);
  readonly opened = signal(false);
  readonly error = signal<string | null>(null);

  readonly highlightedIndex = signal(-1);
  readonly selectedAccount = signal<Account | null>(null);

  private readonly search$ = new Subject<string>();

  constructor() {
    effect(() => {
      const account = this.value();
      this.searchText.set(account?.accountName ?? '');
      this.selectedAccount.set(account ?? null);
      if (!account) {
        this.accounts.set([]);
        this.opened.set(false);
        this.highlightedIndex.set(-1);
        this.error.set(null);
      }
    });

    this.search$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap(pattern => {
          console.log('pattern: ' + pattern);
          const trimmed = pattern.trim();

          this.error.set(null);

          if (trimmed.length < 3) {
            this.loading.set(false);
            return of([]);
          }

          this.loading.set(true);

          return this.accountApi.searchAccounts(trimmed)
          .pipe(
            catchError(() => {
              this.error.set('Failed to load accounts');
              return of([]);
            }),
            finalize(() => this.loading.set(false)),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((items) => {
        this.accounts.set(items);
        this.highlightedIndex.set(items.length > 0 ? 0 : -1);
        const searchable = this.searchText().trim().length >= 3;
        this.opened.set(searchable);
      });
  }

  onInput(value: string) {
    this.searchText.set(value);
    this.search$.next(value);
  }

  selectAccount(account: Account) {
    this.selectedAccount.set(account);
    this.searchText.set(account.accountName);
    this.accounts.set([]);
    this.highlightedIndex.set(-1);
    this.opened.set(false);
    this.accountSelected.emit(account);
  }

  onKeyDown($event: KeyboardEvent) {
    if (!this.opened()) return;

    const accounts = this.accounts();
    switch ($event.key) {
      case 'ArrowDown':
        $event.preventDefault();
        this.highlightedIndex.update(index => Math.min(index + 1, accounts.length - 1));
        break;
      case 'ArrowUp':
        $event.preventDefault();
        this.highlightedIndex.update(index => Math.max(index - 1, 0));
        break;
      case 'Enter':
        if (!$event.ctrlKey && this.highlightedIndex() >= 0) {
          $event.preventDefault();
          $event.stopPropagation();
          this.selectAccount(accounts[this.highlightedIndex()]);
        }
        break;
      case 'Escape':
        this.opened.set(false);
        this.highlightedIndex.set(-1);
        break;
      case 'Tab':
        if (this.opened() && this.highlightedIndex() >= 0) {
          this.selectAccount(accounts[this.highlightedIndex()]);
        }
        break;
    }
  }

  hideDropdown() {
    setTimeout(() => this.opened.set(false), 200);
  }
}