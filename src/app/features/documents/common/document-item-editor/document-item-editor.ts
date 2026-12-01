import { Component, inject, input, output, viewChild } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { NumberFormatService } from "../../../../core/locale/number-format.service";
import { ItemAutocompleteComponent } from "../../../autocomplete/item/item-autocomplete";
import { ItemCommentAutocompleteComponent } from "../../../autocomplete/itemcomment/item-comment-autocomplete";
import { NumberInputComponent } from "../../../common/numberinput/number-input";
import { DocumentItemDraft } from "../../model/document-item-draft.model";
import { ItemType } from "../../model/item-type.model";

@Component({
  selector: 'app-document-item-editor',
  imports: [
    FormsModule,
    ItemAutocompleteComponent,
    ItemCommentAutocompleteComponent,
    NumberInputComponent
  ],
  templateUrl: './document-item-editor.html',
  styleUrls: ['./document-item-editor.css'],
})
export class DocumentItemEditor {
  private readonly numberFormatService = inject(NumberFormatService);
  private readonly itemAutocomplete = viewChild(ItemAutocompleteComponent);

  readonly item = input.required<DocumentItemDraft>();
  readonly itemTypes = input.required<ItemType[]>();
  readonly validationErrors = input<string[]>([]);

  readonly itemChange = output<Partial<DocumentItemDraft>>();
  readonly submitItem = output<void>();

  get total(): number {
    const item = this.item();
    return this.numberFormatService.calculateDocumentItemTotal(item.itemQuantity, item.itemPrice, item.itemType);
  }

  get formattedTotal(): string {
    return this.numberFormatService.format(this.total, 2);
  }

  get totalClass(): string {
    return this.numberFormatService.getTotalClass(this.total);
  }

  focusItem() {
    this.itemAutocomplete()?.focus();
  }

  onFormEnter(event: Event) {
    const keyboardEvent = event as KeyboardEvent;

    if (keyboardEvent.defaultPrevented) return;
    if (keyboardEvent.ctrlKey) return;

    const target = keyboardEvent.target as HTMLElement;
    if (target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON') return;

    keyboardEvent.preventDefault();
    keyboardEvent.stopPropagation();
    this.submitItem.emit();
  }
}