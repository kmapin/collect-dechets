import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AdminWasteReference, emptyForm, toForm, toPayload } from './admin-waste-reference';
import { WasteReference, WasteReferenceService } from '../../../../../services/waste-reference.service';
import { AuthService } from '../../../../../services/auth.service';
import { NotificationService } from '../../../../../services/notification.service';
import { ConfirmDialogService } from '../../../../../services/confirm-dialog.service';

const ref = (over: Partial<WasteReference> = {}): WasteReference => ({
  _id: 'a1', name: 'Recyclables', code: 'recyclables', description: '', icon: 'recycling', color: '#10b981',
  binColor: 'Vert', frequency: '', tips: ['Rincer', 'Aplatir'], instructions: [], acceptedItems: [], rejectedItems: [],
  order: 1, active: true, ...over,
});

describe('AdminWasteReference (T78)', () => {
  let service: jasmine.SpyObj<WasteReferenceService>;

  beforeEach(() => {
    service = jasmine.createSpyObj('WasteReferenceService', ['listAll', 'create', 'update', 'remove']);
    service.listAll.and.returnValue(of([ref()]));
    TestBed.configureTestingModule({
      imports: [AdminWasteReference],
      providers: [
        provideRouter([]),
        { provide: WasteReferenceService, useValue: service },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ role: 'super_admin' }) } },
        { provide: NotificationService, useValue: jasmine.createSpyObj('N', ['showSuccess', 'showError']) },
        { provide: ConfirmDialogService, useValue: { confirm: () => Promise.resolve(true) } },
      ],
    });
  });

  it('convertit le formulaire (listes une par ligne, code vide → null)', () => {
    const f = toForm(ref());
    expect(f.tips).toBe('Rincer\nAplatir');
    const p = toPayload({ ...emptyForm(), name: ' Verts ', tips: ' a \n\n b ' });
    expect(p.name).toBe('Verts');
    expect(p.code).toBeNull();
    expect(p.tips).toEqual(['a', 'b']);
  });

  it('crée une fiche et refuse un code déjà utilisé', () => {
    const fixture = TestBed.createComponent(AdminWasteReference);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    expect(c.items().length).toBe(1);

    c.startCreate();
    expect(c.form.order).toBe(2);
    c.form.name = 'Doublon';
    c.form.code = 'recyclables';
    c.save();
    expect(c.formError()).toContain('déjà utilisé');
    expect(service.create).not.toHaveBeenCalled();

    service.create.and.returnValue(of(ref({ _id: 'b2', name: 'Verts', code: 'verts' })));
    c.form.code = 'verts';
    c.save();
    expect(service.create).toHaveBeenCalled();
    expect(c.editingId()).toBeNull();
  });

  it('affiche le message du serveur en cas d\'échec et bascule le statut', () => {
    const fixture = TestBed.createComponent(AdminWasteReference);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    c.startEdit(c.items()[0]);
    service.update.and.returnValue(throwError(() => ({ error: { message: 'Code invalide.' } })));
    c.save();
    expect(c.formError()).toBe('Code invalide.');

    c.cancel();
    service.update.and.returnValue(of(ref({ active: false })));
    c.toggleActive(c.items()[0]);
    expect(c.items()[0].active).toBe(false);
  });

  it('filtre par statut et par recherche sans accents, trie par ordre et calcule les indicateurs', () => {
    service.listAll.and.returnValue(of([
      ref({ _id: 'c', name: 'Spéciaux', code: 'speciaux', order: 3, active: false }),
      ref({ _id: 'a', name: 'Recyclables', code: 'recyclables', order: 1 }),
      ref({ _id: 'b', name: 'Déchets verts', code: null, binColor: 'Marron', order: 2 }),
    ]));
    const fixture = TestBed.createComponent(AdminWasteReference);
    fixture.detectChanges();
    const c = fixture.componentInstance;

    expect(c.itemsFiltres().map((i) => i._id)).toEqual(['a', 'b', 'c']);
    expect(c.stats()).toEqual(jasmine.objectContaining({ total: 3, publiees: 2, masquees: 1, codes: 2, codesTotal: 5 }));

    c.filtreStatut.set('masquees');
    expect(c.itemsFiltres().map((i) => i._id)).toEqual(['c']);

    c.filtreStatut.set('tous');
    c.recherche.set('speciaux');
    expect(c.itemsFiltres().map((i) => i._id)).toEqual(['c']);
    c.recherche.set('marron');
    expect(c.itemsFiltres().map((i) => i._id)).toEqual(['b']);

    c.reinitialiserFiltres();
    expect(c.itemsFiltres().length).toBe(3);
    expect(c.nbLignes(' a \n\n b \n')).toBe(2);
  });
});
