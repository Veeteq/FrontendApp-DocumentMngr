import { AfterViewInit, Component, effect, ElementRef, inject, OnInit, signal, viewChild } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { Router } from "@angular/router";
import { finalize } from "rxjs";
import { getApplicationErrorMessage } from "../../../core/auth/http-error.interceptor";
import { ToastService } from "../../common/toast/toast.service";
import { DocumentItemEditor } from "../common/document-item-editor/document-item-editor";
import { DocumentItemList } from "../common/document-item-list/document-item-list";
import { DocumentsByDate } from "../common/documents-by-date/documents-by-date";
import { Header } from "../common/header/header";
import { OtherProperties } from "../common/other-properties/other-properties";
import { DocumentDraft } from "../model/document-draft.model";
import { DocumentItemDraft } from "../model/document-item-draft.model";
import { ItemType } from "../model/item-type.model";
import { DocumentApiService } from "../service/document-api.service";
import { DocumentRepositoryService } from "../service/document-repository.service";
import { DocumentRequestMapperService } from "../service/document-request-mapper.service";
import { DocumentValidationService } from "../service/document-validation.service";
import { extractDocumentId } from "../service/document.utils";

@Component({
  selector: 'app-multiitem-document-create',
  imports: [
    FormsModule,
    Header,
    DocumentsByDate,
    OtherProperties,
    DocumentItemEditor,
    DocumentItemList
  ],
  templateUrl: './multiitem-document-create.html',
  styleUrl: './multiitem-document-create.css',
})
export class MultiItemDocumentCreate implements OnInit, AfterViewInit {
  private readonly repository = inject(DocumentRepositoryService);
  private readonly documentApi = inject(DocumentApiService);
  private readonly toastService = inject(ToastService);
  private readonly documentValidationService = inject(DocumentValidationService);
  private readonly documentRequestMapper = inject(DocumentRequestMapperService);
  private readonly router = inject(Router);

  private readonly header = viewChild(Header);
  private readonly documentItemEditor = viewChild(DocumentItemEditor);
  private readonly addItemButton = viewChild<ElementRef<HTMLButtonElement>>('addItemButton');

  readonly itemTypes = Object.values(ItemType);
  readonly draft = this.repository.draft;

  readonly documentItemDraft = signal<DocumentItemDraft | null>(null);
  readonly itemValidationErrors = signal<string[]>([]);
  readonly validationErrors = signal<string[]>([]);
  readonly editingItemIndex = signal<number | null>(null);
  readonly creating = signal(false);
  readonly focusDocumentItemRequested = signal(false);
  readonly focusAddItemButtonRequested = signal(false);

  constructor() {
    effect(() => {
      const documentItemEditor = this.documentItemEditor();
      const focusRequested = this.focusDocumentItemRequested();
      if (!documentItemEditor || !focusRequested) return;

      this.focusDocumentItemRequested.set(false);
      documentItemEditor.focusItem();
    });

    effect(() => {
      const addItemButton = this.addItemButton();
      const focusRequested = this.focusAddItemButtonRequested();
      if (!addItemButton || !focusRequested) return;

      this.focusAddItemButtonRequested.set(false);
      addItemButton.nativeElement.focus();
    });
  }

  ngOnInit(): void {
    const hasPreparedDraft = this.repository.consumePreparedDraft();
    if (hasPreparedDraft && this.repository.draft()) return; //DO NOT init document if document is converted from simple to standard

    this.repository.initDocument({});
  }

  ngAfterViewInit(): void {
    queueMicrotask(() => this.header()?.focusDocumentName());
  }

  initDocumentItem(): void {
    this.itemValidationErrors.set([]);
    this.editingItemIndex.set(null);
    this.documentItemDraft.set({
      itemType: ItemType.EXP,
      itemQuantity: 1,
      itemPrice: 0,
      itemComment: '',
    });
    this.focusDocumentItemRequested.set(true);
  }

  cancelDocumentItem(): void {
    this.closeDocumentItemEditor();
    this.focusAddItemButtonRequested.set(true);
  }

  saveDocumentItem(): boolean {
    const item = this.documentItemDraft();
    if (!item) return false;

    const errors = this.documentValidationService.validateDocumentItem(item);
    this.itemValidationErrors.set(errors);
    if (errors.length > 0) {
      console.log('errors: ' + errors);
      return false;
    }
    const document = this.repository.draft();
    if (!document) return false;

    const editingIndex = this.editingItemIndex();

    if (editingIndex == null) {
      //Add
      this.repository.updateDraft({
        documentItems: [...document.documentItems, { ...item }],
      });
    } else {
      //Update
      this.repository.updateDraft({
        documentItems: document.documentItems.map((existingItem, index) =>
          index === editingIndex ? { ...item } : existingItem,
        ),
      });
    }
    this.closeDocumentItemEditor();
    return true;
  }

  deleteDocumentItem(index: number): void {
    const document = this.draft();
    if (!document) return;

    this.repository.updateDraft({
      documentItems: document.documentItems.filter((_, itemIndex) => itemIndex !== index),
    });
  }

  editDocumentItem(index: number): void {
    const document = this.draft();
    if (!document) return;

    const documentItem = document.documentItems[index];
    if (!documentItem) return;

    this.itemValidationErrors.set([]);
    this.editingItemIndex.set(index);

    this.documentItemDraft.set({
      ...documentItem,
    });
    this.focusDocumentItemRequested.set(true);
  }

  updateDocumentItemDraft(patch: Partial<DocumentItemDraft>): void {
    const item = this.documentItemDraft();
    if (!item) return;
    this.documentItemDraft.set({
      ...item,
      ...patch,
    });
  }

  updateDocumentDraft(patch: Partial<DocumentDraft>) {
    this.repository.updateDraft(patch);
  }

  submit(): void {
    if (this.creating()) return;

    const document = this.draft();
    if (!document) return;

    if (this.documentItemDraft()) {
      this.toastService.error('Add or cancel the currently edited item before creating the document');
      return;
    }

    //Error handling
    const errors = this.documentValidationService.validateDocument(document);
    this.validationErrors.set(errors);

    if (errors.length > 0) {
      this.toastService.error('Please correct the validation errors');
      console.error('Validation errors', errors);
      return;
    }

    // Convert to request DTO
    const request = this.documentRequestMapper.toCreateDocumentRequest(document);

    //Send request to API
    this.creating.set(true);
    this.documentApi
      .createDocument(request)
      .pipe(finalize(() => this.creating.set(false)))
      .subscribe({
        next: (response) => {
          const location = response.headers.get('Location');
          this.toastService.success('Document created successfully');
          const documentId = extractDocumentId(location);
          if (documentId != null) {
            this.router.navigate(['/documents/details', documentId]);
            return;
          }
          this.resetForm();
        },
        error: (error) => {
          this.handleHttpError(error, 'Unable to create document');
        },
      });
  }

  onFormEnter(event: Event) {
    const keyboardEvent = event as KeyboardEvent;
    if (keyboardEvent.ctrlKey) return;
    if (keyboardEvent.defaultPrevented) return;

    if (this.documentItemDraft()) {
      keyboardEvent.preventDefault();
      return;
    }

    const target = keyboardEvent.target as HTMLElement;
    if (target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON') return;

    keyboardEvent.preventDefault();
    this.submit();
  }

  onCtrlEnter(event: Event) {
    const keyboardEvent = event as KeyboardEvent;
    if (keyboardEvent.ctrlKey && keyboardEvent.key === 'Enter') {
      if (keyboardEvent.defaultPrevented) return;
      keyboardEvent.preventDefault();
      keyboardEvent.stopPropagation();

      if (this.documentItemDraft()) {
        const saved = this.saveDocumentItem();
        if (!saved) return;
      }

      this.submit();
    }
  }

  onCtrlShiftA(event: Event) {
    const keyboardEvent = event as KeyboardEvent;
    if (keyboardEvent.altKey) return;
    if (keyboardEvent.ctrlKey && keyboardEvent.shiftKey && keyboardEvent.key.toLowerCase() === 'a') {
      if (keyboardEvent.defaultPrevented) return;
      if (this.creating() || this.documentItemDraft()) return;
      
      keyboardEvent.preventDefault();
      keyboardEvent.stopPropagation();

      this.initDocumentItem();
    }
  }

  resetForm(): void {
  this.closeDocumentItemEditor();

  this.validationErrors.set([]);
  this.focusDocumentItemRequested.set(false);
  this.focusAddItemButtonRequested.set(false);

  this.repository.initDocument({});
  }

  cancel(): void {
    this.resetForm();
    this.router.navigate(['/documents/list']);
  }

  saveDocumentItemOnEnterBtn(): void {
    const saved = this.saveDocumentItem();
    if (!saved) return;
    this.focusAddItemButtonRequested.set(true);
  }

  private closeDocumentItemEditor(): void {
    this.documentItemDraft.set(null);
    this.editingItemIndex.set(null);
    this.itemValidationErrors.set([]);
  }

  private handleHttpError(error: unknown, fallback: string): void {
    const message = getApplicationErrorMessage(error, fallback);
    this.toastService.error(message);
    console.error(fallback, error);
  }

}