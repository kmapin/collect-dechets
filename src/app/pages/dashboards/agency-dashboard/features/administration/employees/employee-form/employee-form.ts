import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { forkJoin } from 'rxjs';
import { EmployeeAdministrationService } from '../employee-administration.service';
import { Employee, EmployeeAddress, EMPLOYEE_ROLES } from '../employee.model';
import { NotificationService } from '../../../../../../../services/notification.service';
import { TerritoryHttpService } from '../../../../../../../services/territory-http.service';
import { Arrondissement, City, Quartier, Sector } from '../../../../../../../models/countries-org.model';
import { TerritorySelectComponent, TerritoryOption, toTerritoryOptionsById } from '../../../../../../../shared/territory-select/territory-select';
import { PhoneInputDirective } from '../../../../../../../shared/phone-input.directive';

/** Même validateur que agency-dashboard.ts::passwordMatchValidator (mot de passe requis
 * uniquement à la création — voir toggleValidateursMotDePasse ci-dessous). */
function passwordMatchValidator(): ValidatorFn {
  return (group): ValidationErrors | null => {
    const password = group.get('password')?.value;
    const confirmPassword = group.get('confirmPassword')?.value;
    if (!password && !confirmPassword) return null;
    return password === confirmPassword ? null : { passwordMismatch: true };
  };
}

@Component({
  selector: 'app-employee-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, TerritorySelectComponent, PhoneInputDirective],
  templateUrl: './employee-form.html',
  styleUrl: './employee-form.scss',
})
export class EmployeeForm implements OnChanges, OnInit {
  /** null = création, sinon édition de cet employé. */
  @Input() employee: Employee | null = null;
  @Output() saved = new EventEmitter<Employee>();
  @Output() cancelled = new EventEmitter<void>();

  readonly roles = EMPLOYEE_ROLES;
  form: FormGroup;
  enregistrementEnCours = false;
  erreurApi = '';
  afficherMotDePasse = false;
  afficherConfirmationMotDePasse = false;

  private territoiresCharges = false;
  private toutesLesVilles: City[] = [];
  private tousLesArrondissements: Arrondissement[] = [];
  private tousLesSecteurs: Sector[] = [];
  private tousLesQuartiers: Quartier[] = [];
  territoireError = '';

  paysOptions: TerritoryOption[] = [];
  villesOptions: TerritoryOption[] = [];
  arrondissementsOptions: TerritoryOption[] = [];
  secteursOptions: TerritoryOption[] = [];
  quartiersOptions: TerritoryOption[] = [];

  selectedPaysId: string | number | null = null;
  selectedVilleId: string | number | null = null;
  selectedArrondissementId: string | number | null = null;
  selectedSecteurId: string | number | null = null;
  selectedQuartierId: string | number | null = null;
  isLoadingTerritoires = false;

  get estEdition(): boolean {
    return !!this.employee;
  }

  constructor(
    private fb: FormBuilder,
    private employeeAdministrationService: EmployeeAdministrationService,
    private notification: NotificationService,
    private territoryService: TerritoryHttpService,
  ) {
    this.form = this.creerFormulaire();
  }

  ngOnInit(): void {
    this.chargerTerritoires();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['employee']) {
      this.form = this.creerFormulaire();
      this.erreurApi = '';
      if (this.territoiresCharges) {
        this.synchroniserSelectsDepuisAdresse();
      }
    }
  }

  private chargerTerritoires(): void {
    this.isLoadingTerritoires = true;
    forkJoin({
      pays: this.territoryService.getCountries(),
      villes: this.territoryService.getAllCities(),
      arrondissements: this.territoryService.getAllArrondissements(),
      secteurs: this.territoryService.getAllSectors(),
      quartiers: this.territoryService.getAllNeighborhoods(),
    }).subscribe({
      next: ({ pays, villes, arrondissements, secteurs, quartiers }) => {
        // Valeurs en chaîne : selectedPaysId est une chaîne (comme l'ancien <select> natif).
        this.paysOptions = toTerritoryOptionsById(pays).map((o) => ({ ...o, value: String(o.value) }));
        this.toutesLesVilles = villes;
        this.tousLesArrondissements = arrondissements;
        this.tousLesSecteurs = secteurs;
        this.tousLesQuartiers = quartiers;
        this.territoiresCharges = true;
        this.isLoadingTerritoires = false;
        this.territoireError = '';
        this.synchroniserSelectsDepuisAdresse();
      },
      error: () => {
        this.isLoadingTerritoires = false;
        this.territoireError = 'Impossible de charger le découpage territorial.';
      },
    });
  }

  private _memeNom(a: string | undefined | null, b: string | undefined | null): boolean {
    return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
  }

  private idPaysVille(ville: City): string {
    return ville.countryId || ville.country?.id || '';
  }

  private idVilleArrondissement(arrondissement: Arrondissement): string {
    return arrondissement.cityId || arrondissement.city?.id || '';
  }

  private idArrondissementSecteur(secteur: Sector): string {
    return secteur.arrondissementId || secteur.arrondissement?.id || '';
  }

  private idVilleSecteur(secteur: Sector): string {
    return secteur.cityId || secteur.arrondissement?.cityId || secteur.arrondissement?.city?.id || '';
  }

  private idSecteurQuartier(quartier: Quartier): string {
    return quartier.sectorId || quartier.sector?.id || '';
  }

  private idArrondissementQuartier(quartier: Quartier): string {
    return quartier.arrondissementId || quartier.sector?.arrondissementId || quartier.sector?.arrondissement?.id || '';
  }

  private idVilleQuartier(quartier: Quartier): string {
    return quartier.cityId || quartier.sector?.cityId || quartier.sector?.arrondissement?.cityId
      || quartier.sector?.arrondissement?.city?.id || '';
  }

  changerPays(id: string | number | null): void {
    this.selectedPaysId = id;
    this.selectedVilleId = null;
    this.selectedArrondissementId = null;
    this.viderSousNiveaux();
    this.villesOptions = id
      ? toTerritoryOptionsById(this.toutesLesVilles.filter((ville) => this.idPaysVille(ville) === id))
      : [];
    this.arrondissementsOptions = [];
    this.territoireError = '';

    const groupe = this.adresseGroup();
    groupe.get('city')?.setValue('');
    groupe.get('arrondissement')?.setValue('');
    groupe.get('sector')?.setValue('');
    groupe.get('neighborhood')?.setValue('');
    this.actualiserValidateursTerritoriaux();
  }

  private actualiserValidateursTerritoriaux(): void {
    const groupe = this.adresseGroup();
    const champs = [
      { nom: 'arrondissement', requis: this.arrondissementsOptions.length > 0 },
      { nom: 'sector', requis: this.secteursOptions.length > 0 },
      { nom: 'neighborhood', requis: this.quartiersOptions.length > 0 },
    ];

    for (const champ of champs) {
      const controle = groupe.get(champ.nom);
      controle?.setValidators(champ.requis ? [Validators.required] : []);
      controle?.updateValueAndValidity({ emitEvent: false });
    }
  }

  /** Restaure d'abord les références, avec repli sur les libellés historiques. */
  private synchroniserSelectsDepuisAdresse(): void {
    const adresse = this.employee?.address ?? this.form.get('address')?.value ?? {};

    const ville = adresse.cityId
      ? this.toutesLesVilles.find((item) =>
          String(item.id) === String(adresse.cityId)
          && (!adresse.countryId || this.idPaysVille(item) === String(adresse.countryId)),
        )
      : this.toutesLesVilles.find((item) =>
          this._memeNom(item.name, adresse.city)
          && (!adresse.countryId || this.idPaysVille(item) === String(adresse.countryId)),
        );
    this.selectedVilleId = ville?.id ?? null;
    this.selectedPaysId = adresse.countryId
      ? String(adresse.countryId)
      : ville ? this.idPaysVille(ville) || null : null;
    this.adresseGroup().get('city')?.setValue(ville?.name ?? '');
    this.villesOptions = this.selectedPaysId
      ? toTerritoryOptionsById(this.toutesLesVilles.filter((item) => this.idPaysVille(item) === this.selectedPaysId))
      : [];
    this.arrondissementsOptions = this.selectedVilleId
      ? toTerritoryOptionsById(this.tousLesArrondissements.filter(
          (item) => this.idVilleArrondissement(item) === this.selectedVilleId,
        ))
      : [];

    if (this.arrondissementsOptions.length) {
      const arrondissement = adresse.arrondissementId
        ? this.tousLesArrondissements.find((item) =>
            String(item.id) === String(adresse.arrondissementId)
            && this.idVilleArrondissement(item) === this.selectedVilleId,
          )
        : this.tousLesArrondissements.find((item) =>
            this.idVilleArrondissement(item) === this.selectedVilleId
            && this._memeNom(item.name, adresse.arrondissement),
          );
      this.selectedArrondissementId = arrondissement?.id ?? null;
      this.adresseGroup().get('arrondissement')?.setValue(arrondissement?.name ?? '');
      if (arrondissement) {
        this.restaurerSousNiveauxArrondissement(
          arrondissement.id,
          adresse.sector,
          adresse.neighborhood,
          adresse.sectorId,
          adresse.neighborhoodId,
        );
      } else {
        this.adresseGroup().get('sector')?.setValue('');
        this.adresseGroup().get('neighborhood')?.setValue('');
        this.viderSousNiveaux();
      }
    } else if (this.selectedVilleId) {
      this.selectedArrondissementId = null;
      this.adresseGroup().get('arrondissement')?.setValue('');
      this.preparerSousNiveauxVille(
        this.selectedVilleId,
        adresse.sector,
        adresse.neighborhood,
        adresse.sectorId,
        adresse.neighborhoodId,
      );
    } else {
      this.selectedArrondissementId = null;
      this.adresseGroup().get('city')?.setValue('');
      this.adresseGroup().get('arrondissement')?.setValue('');
      this.adresseGroup().get('sector')?.setValue('');
      this.adresseGroup().get('neighborhood')?.setValue('');
      this.viderSousNiveaux();
    }
    this.actualiserValidateursTerritoriaux();
  }

  private adresseGroup(): FormGroup {
    return this.form.get('address') as FormGroup;
  }

  changerVille(id: string | number | null): void {
    const ville = this.villesOptions.find((option) => option.value === id);
    this.selectedVilleId = ville?.value ?? null;
    this.selectedArrondissementId = null;
    this.selectedSecteurId = null;
    this.selectedQuartierId = null;
    this.arrondissementsOptions = ville
      ? toTerritoryOptionsById(this.tousLesArrondissements.filter(
          (item) => this.idVilleArrondissement(item) === String(ville.value),
        ))
      : [];
    const nom = ville?.label ?? '';
    const groupe = this.adresseGroup();
    groupe.get('city')?.setValue(nom);
    groupe.get('city')?.markAsTouched();
    groupe.get('arrondissement')?.setValue('');
    groupe.get('sector')?.setValue('');
    groupe.get('neighborhood')?.setValue('');
    this.secteursOptions = [];
    this.quartiersOptions = [];
    if (ville && !this.arrondissementsOptions.length) this.preparerSousNiveauxVille(String(ville.value));
    this.actualiserValidateursTerritoriaux();
  }

  changerArrondissement(id: string | number | null): void {
    this.selectedArrondissementId = id;
    this.selectedSecteurId = null;
    this.selectedQuartierId = null;
    this.secteursOptions = id
      ? toTerritoryOptionsById(this.tousLesSecteurs.filter((s) => this.idArrondissementSecteur(s) === id))
      : [];
    this.quartiersOptions = [];

    const nom = this.arrondissementsOptions.find((o) => o.value === id)?.label ?? '';
    const groupe = this.adresseGroup();
    groupe.get('arrondissement')?.setValue(nom);
    groupe.get('arrondissement')?.markAsTouched();
    groupe.get('sector')?.setValue('');
    groupe.get('neighborhood')?.setValue('');
    if (id && !this.secteursOptions.length) this.preparerQuartiersArrondissement(String(id));
    this.actualiserValidateursTerritoriaux();
  }

  changerSecteur(id: string | number | null): void {
    this.selectedSecteurId = id;
    this.selectedQuartierId = null;
    this.quartiersOptions = id
      ? toTerritoryOptionsById(this.tousLesQuartiers.filter((q) => this.idSecteurQuartier(q) === id))
      : [];

    const nom = this.secteursOptions.find((o) => o.value === id)?.label ?? '';
    const groupe = this.adresseGroup();
    groupe.get('sector')?.setValue(nom);
    groupe.get('sector')?.markAsTouched();
    groupe.get('neighborhood')?.setValue('');
    this.actualiserValidateursTerritoriaux();
  }

  changerQuartier(id: string | number | null): void {
    this.selectedQuartierId = id;
    const nom = this.quartiersOptions.find((o) => o.value === id)?.label ?? '';
    const groupe = this.adresseGroup();
    groupe.get('neighborhood')?.setValue(nom);
    groupe.get('neighborhood')?.markAsTouched();
  }

  private viderSousNiveaux(): void {
    this.secteursOptions = [];
    this.quartiersOptions = [];
    this.selectedSecteurId = null;
    this.selectedQuartierId = null;
  }

  private preparerSousNiveauxVille(
    cityId: string,
    secteurEnregistre = '',
    quartierEnregistre = '',
    secteurId?: string,
    quartierId?: string,
  ): void {
    this.secteursOptions = toTerritoryOptionsById(this.tousLesSecteurs.filter(
      (item) => !this.idArrondissementSecteur(item) && this.idVilleSecteur(item) === cityId,
    ));
    if (this.secteursOptions.length) {
      const secteur = this.tousLesSecteurs.find(
        (item) => !this.idArrondissementSecteur(item)
          && this.idVilleSecteur(item) === cityId
          && (secteurId
            ? String(item.id) === String(secteurId)
            : this._memeNom(item.name, secteurEnregistre)),
      );
      this.selectedSecteurId = secteur?.id ?? null;
      this.adresseGroup().get('sector')?.setValue(secteur?.name ?? '');
      this.quartiersOptions = secteur
        ? toTerritoryOptionsById(this.tousLesQuartiers.filter((item) => this.idSecteurQuartier(item) === secteur.id))
        : [];
      const quartier = quartierId
        ? this.quartiersOptions.find((item) => String(item.value) === String(quartierId))
        : this.quartiersOptions.find((item) => this._memeNom(item.label, quartierEnregistre));
      this.selectedQuartierId = quartier?.value ?? null;
      this.adresseGroup().get('neighborhood')?.setValue(quartier?.label ?? '');
      return;
    }

    this.selectedSecteurId = null;
    this.adresseGroup().get('sector')?.setValue('');
    this.quartiersOptions = toTerritoryOptionsById(this.tousLesQuartiers.filter(
      (item) => !this.idSecteurQuartier(item) && !this.idArrondissementQuartier(item) && this.idVilleQuartier(item) === cityId,
    ));
    const quartier = quartierId
      ? this.quartiersOptions.find((item) => String(item.value) === String(quartierId))
      : this.quartiersOptions.find((item) => this._memeNom(item.label, quartierEnregistre));
    this.selectedQuartierId = quartier?.value ?? null;
    this.adresseGroup().get('neighborhood')?.setValue(quartier?.label ?? '');
  }

  private restaurerSousNiveauxArrondissement(
    arrondissementId: string,
    secteurEnregistre = '',
    quartierEnregistre = '',
    secteurId?: string,
    quartierId?: string,
  ): void {
    this.secteursOptions = toTerritoryOptionsById(this.tousLesSecteurs.filter(
      (item) => this.idArrondissementSecteur(item) === arrondissementId,
    ));
    if (this.secteursOptions.length) {
      const secteur = this.tousLesSecteurs.find(
        (item) => this.idArrondissementSecteur(item) === arrondissementId
          && (secteurId
            ? String(item.id) === String(secteurId)
            : this._memeNom(item.name, secteurEnregistre)),
      );
      this.selectedSecteurId = secteur?.id ?? null;
      this.adresseGroup().get('sector')?.setValue(secteur?.name ?? '');
      this.quartiersOptions = secteur
        ? toTerritoryOptionsById(this.tousLesQuartiers.filter((item) => this.idSecteurQuartier(item) === secteur.id))
        : [];
      const quartier = quartierId
        ? this.quartiersOptions.find((item) => String(item.value) === String(quartierId))
        : this.quartiersOptions.find((item) => this._memeNom(item.label, quartierEnregistre));
      this.selectedQuartierId = quartier?.value ?? null;
      this.adresseGroup().get('neighborhood')?.setValue(quartier?.label ?? '');
      return;
    }

    this.selectedSecteurId = null;
    this.adresseGroup().get('sector')?.setValue('');
    this.preparerQuartiersArrondissement(arrondissementId, quartierEnregistre, quartierId);
  }

  private preparerQuartiersArrondissement(arrondissementId: string, quartierEnregistre = '', quartierId?: string): void {
    this.quartiersOptions = toTerritoryOptionsById(this.tousLesQuartiers.filter(
      (item) => !this.idSecteurQuartier(item) && this.idArrondissementQuartier(item) === arrondissementId,
    ));
    const quartier = quartierId
      ? this.quartiersOptions.find((item) => String(item.value) === String(quartierId))
      : this.quartiersOptions.find((item) => this._memeNom(item.label, quartierEnregistre));
    this.selectedQuartierId = quartier?.value ?? null;
    this.adresseGroup().get('neighborhood')?.setValue(quartier?.label ?? '');
  }

  private creerFormulaire(): FormGroup {
    const e = this.employee;
    return this.fb.group(
      {
        firstName: [e?.firstName ?? '', [Validators.required, Validators.minLength(2)]],
        lastName: [e?.lastName ?? '', [Validators.required, Validators.minLength(2)]],
        // Optionnel côté backend (services/employeesAdministration.js) — connexion
        // possible par téléphone seul, même règle que le formulaire employé existant.
        email: [e?.email ?? '', [Validators.email]],
        password: ['', this.estEdition ? [] : [Validators.required, Validators.minLength(6)]],
        confirmPassword: ['', this.estEdition ? [] : [Validators.required]],
        phone: [e?.phone ?? '', [Validators.required, Validators.pattern(/^[0-9+\-\s]+$/)]],
        role: [e?.role ?? '', Validators.required],
        address: this.fb.group({
          street: [e?.address?.street ?? ''],
          arrondissement: [e?.address?.arrondissement ?? ''],
          sector: [e?.address?.sector ?? ''],
          doorNumber: [e?.address?.doorNumber ?? ''],
          doorColor: [e?.address?.doorColor ?? ''],
          neighborhood: [e?.address?.neighborhood ?? '', Validators.required],
          city: [e?.address?.city ?? '', Validators.required],
          postalCode: [e?.address?.postalCode ?? ''],
        }),
      },
      { validators: passwordMatchValidator() },
    );
  }

  private adresseAvecIds(adresse: EmployeeAddress): EmployeeAddress {
    const ville = this.villesOptions.find((option) => String(option.value) === String(this.selectedVilleId));
    const arrondissement = this.arrondissementsOptions.find(
      (option) => String(option.value) === String(this.selectedArrondissementId),
    );
    const secteur = this.secteursOptions.find((option) => String(option.value) === String(this.selectedSecteurId));
    const quartier = this.quartiersOptions.find((option) => String(option.value) === String(this.selectedQuartierId));

    return {
      ...adresse,
      ...(ville && this.selectedPaysId ? { countryId: String(this.selectedPaysId) } : {}),
      ...(ville ? { cityId: String(ville.value) } : {}),
      ...(arrondissement ? { arrondissementId: String(arrondissement.value) } : {}),
      ...(secteur ? { sectorId: String(secteur.value) } : {}),
      ...(quartier ? { neighborhoodId: String(quartier.value) } : {}),
    };
  }

  basculerAffichageMotDePasse(): void {
    this.afficherMotDePasse = !this.afficherMotDePasse;
  }

  basculerAffichageConfirmationMotDePasse(): void {
    this.afficherConfirmationMotDePasse = !this.afficherConfirmationMotDePasse;
  }

  champInvalide(nomChamp: string): boolean {
    const champ = this.form.get(nomChamp);
    return !!champ && champ.invalid && (champ.dirty || champ.touched);
  }

  champAdresseInvalide(nomChamp: string): boolean {
    const champ = this.form.get('address')?.get(nomChamp);
    return !!champ && champ.invalid && (champ.dirty || champ.touched);
  }

  annuler(): void {
    this.cancelled.emit();
  }

  soumettre(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.erreurApi = '';
    this.enregistrementEnCours = true;
    const valeurs = this.form.value;

    const requete$ = this.estEdition
      ? this.employeeAdministrationService.update(this.employee!._id, {
          firstName: valeurs.firstName,
          lastName: valeurs.lastName,
          email: valeurs.email || undefined,
          phone: valeurs.phone,
          role: valeurs.role,
          address: this.adresseAvecIds(valeurs.address),
        })
      : this.employeeAdministrationService.create({
          firstName: valeurs.firstName,
          lastName: valeurs.lastName,
          email: valeurs.email || undefined,
          phone: valeurs.phone,
          password: valeurs.password,
          role: valeurs.role,
          address: this.adresseAvecIds(valeurs.address),
        });

    requete$.subscribe({
      next: (employe) => {
        this.enregistrementEnCours = false;
        this.notification.showSuccess(
          this.estEdition ? 'Employé mis à jour' : 'Employé créé',
          `${employe.firstName} ${employe.lastName} a été ${this.estEdition ? 'mis à jour' : 'créé'} avec succès.`,
        );
        this.saved.emit(employe);
      },
      error: (err: HttpErrorResponse) => {
        this.enregistrementEnCours = false;
        // Doublon téléphone/email ou rôle invalide -> message backend exact
        // (services/employeesAdministration.js), jamais reformulé ici.
        this.erreurApi = err.error?.message ?? "Une erreur est survenue. Veuillez réessayer.";
      },
    });
  }
}
