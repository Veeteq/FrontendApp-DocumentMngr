import { AfterViewInit, Component, inject, OnInit, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { getApplicationErrorMessage } from '../../../core/auth/http-error.interceptor';
import { ToastService } from '../../common/toast/toast.service';
import { DocumentItemEditor } from '../common/document-item-editor/document-item-editor';
import { DocumentsByDate } from '../common/documents-by-date/documents-by-date';
import { Header } from '../common/header/header';
import { OtherProperties } from '../common/other-properties/other-properties';
import { DocumentDraft } from '../model/document-draft.model';
import { DocumentItemDraft } from '../model/document-item-draft.model';
import { ItemType } from '../model/item-type.model';
import { DocumentApiService } from '../service/document-api.service';
import { DocumentRepositoryService } from '../service/document-repository.service';
import { DocumentRequestMapperService } from '../service/document-request-mapper.service';
import { DocumentValidationService } from '../service/document-validation.service';
import { extractDocumentId } from '../service/document.utils';

@Component({
  selector: 'app-document-create',
  imports: [
    FormsModule,
    DocumentsByDate,
    DocumentItemEditor,
    Header,
    OtherProperties
],
  templateUrl: './document-create.html',
  styleUrl: './document-create.css',
})
export class DocumentCreate implements OnInit, AfterViewInit {
  private readonly repository = inject(DocumentRepositoryService);
  private readonly documentApi = inject(DocumentApiService);
  private readonly toastService = inject(ToastService);
  private readonly router = inject(Router);
  private readonly documentValidationService = inject(DocumentValidationService);
  private readonly documentRequestMapper = inject(DocumentRequestMapperService);
  private readonly header = viewChild(Header);

  // Temporary reference data
  readonly itemTypes = Object.values(ItemType);

  // UI state
  readonly creating = signal(false);
  readonly validationErrors = signal<string[]>([]);
  readonly draft = this.repository.draft;

  ngOnInit(): void {
    this.repository.initDocument({});
    this.initDocumentItem();
  }

  ngAfterViewInit(): void {
    queueMicrotask(() => this.header()?.focusDocumentName());
  }

  updateDocumentDraft(patch: Partial<DocumentDraft>) {
    this.repository.updateDraft(patch);
  }

  updateDocumentItem(patch: Partial<DocumentItemDraft>) {
    const draft = this.repository.draft();
    if (!draft) return;

    const documentItem = draft.documentItems[0];
    if (!documentItem) return;

    this.repository.updateDraft({
      documentItems: [
        {
          ...documentItem,
          ...patch,
        },
      ],
    });
  }

  submit(): void {
    if (this.creating()) return; // Prevent multiple submissions

    const document = this.repository.draft();
    if (!document) return;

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
          console.log('Document created at: ' + location);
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

  onCtrlEnter(event: Event) {
    const keyboardEvent = event as KeyboardEvent;
    if (keyboardEvent.ctrlKey && keyboardEvent.key === 'Enter') {
      if (keyboardEvent.defaultPrevented) return;

      keyboardEvent.preventDefault();
      keyboardEvent.stopPropagation();

      this.submit();
    }
  }

  convertToStandard() {
    const document = this.draft();
    if (!document) return;

    const errors = this.documentValidationService.validateDocument(document);

    if (errors.length > 0) {
      this.validationErrors.set(errors);
      this.toastService.error('Complete the current document item before switching');
      return;
    }

    this.repository.prepareDraftDocument(document);
    this.router.navigate(['/documents/standard',]);
  }

  resetForm(): void {
    this.validationErrors.set([]);
    this.repository.initDocument({});
    this.initDocumentItem();
  }

  cancel(): void {
    this.validationErrors.set([]);
    this.repository.initDocument({});
    this.router.navigate(['/documents/list']);
  }

  private initDocumentItem() {
    const draft = this.repository.draft();
    if (!draft) return;
    if (draft.documentItems.length > 0) return;

    this.repository.updateDraft({
      documentItems: [
        {
          itemType: ItemType.EXP,
          itemQuantity: 1,
          itemPrice: 0,
          itemComment: '',
        },
      ],
    });
  }

  private handleHttpError(error: unknown, fallback: string): void {
    const message = getApplicationErrorMessage(error, fallback);
    this.toastService.error(message);
    console.error(fallback, error);
  }

}
