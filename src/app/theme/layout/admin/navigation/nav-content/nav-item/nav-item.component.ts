// Angular import
import { Component, DestroyRef, Injector, Input, OnInit, OnDestroy, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';

// Project import
import { MENU_URLS, NavigationItem } from '../../navigation';
import { isMenuUrlActive } from '../../active-menu-url';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';
import { NeedsDatesApi } from 'src/app/staff/products/needs-dates-api';
import { Role } from 'src/app/shared/Enums/roles';

@Component({
  selector: 'app-nav-item',
  templateUrl: './nav-item.component.html',
  styleUrls: ['./nav-item.component.scss']
})
export class NavItemComponent implements OnInit, OnDestroy {
  @Input() item!: NavigationItem;
  userId: string;
  isVisible: boolean = true; // Controls whether the item is shown
  /** The open screen is this item's (22 Dec 2026: the closest item only, «المطاعم» no longer lights with its report). */
  active = false;
  /** The red number beside the title (28 Dec 2026), for an item with a badge; null shows none. */
  count: number | null = null;
  private userStateSubscription: Subscription;
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  constructor(private configService: ConfigureService) {
    this.userId = this.configService.UserId();

    // Subscribe to user state changes
    this.userStateSubscription = this.configService.userState$.subscribe(() => {
      //console.log('NavItem: User state changed, refreshing visibility for item:', this.item?.id);
      this.refreshUserData();
    });
  }

  ngOnInit() {
    this.updateActive();
    if (this.item?.badge === 'needsDates') {
      const api = this.injector.get(NeedsDatesApi);
      api.count$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((n) => (this.count = n));
      api.loadCount();
    }
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.updateActive());

    // Add a small delay to ensure the component is fully initialized
    setTimeout(() => {
      this.refreshUserData();
    }, 0);
  }

  private updateActive(): void {
    this.active = !!this.item?.url && !this.item.external && isMenuUrlActive(this.router.url, this.item.url, MENU_URLS);
  }

  ngOnDestroy(): void {
    // Clean up subscription
    if (this.userStateSubscription) {
      this.userStateSubscription.unsubscribe();
    }
  }

  // Method to refresh user data when user state changes
  refreshUserData() {
    this.userId = this.configService.UserId();
    this.checkItemVisibility();
  }

  // Method to check if the item should be visible based on current user roles
  // Method to check if the item should be visible based on current user permissions
checkItemVisibility() {
  const userPermissions = this.configService.userPermissions(); 
  const user = this.configService.User();

  // تأمين على اليوزر والبيرميشنز والآيتيم نفسه
  if (!user || !userPermissions || !this.item || (userPermissions.length === 0 && !this.item.roles)) {
    this.isVisible = false;
    return;
  }

  if (this.item.roles && !this.configService.userRoles().some((role: string) => this.item.roles!.includes(role))) {
    this.isVisible = false;
    return;
  }

  // لو الـ item مش محتاج صلاحيات معينة يبقى ظاهر
  if (!this.item.permissions || this.item.permissions.length === 0) {
    this.isVisible = true;
    return;
  }

  // لو عنده أي permission من اللي محتاجها الـ item يبقى ظاهر
  this.isVisible = this.item.permissions.some((perm: string) =>
    userPermissions.includes(perm)
  );
}



 

  // public method
  closeOtherMenu(event: any) {
    const ele = event.target;
    if (ele !== null && ele !== undefined) {
      const parent = ele.parentElement;
      const up_parent = parent.parentElement.parentElement;
      const last_parent = up_parent.parentElement;

      // Remove 'active' class from all sections but preserve 'coded-trigger' for parent collapses
      const sections = document.querySelectorAll('.coded-hasmenu');
      for (let i = 0; i < sections.length; i++) {
        sections[i].classList.remove('active');
        // Don't remove 'coded-trigger' here - let the collapse component handle that
      }

      // Add active class to the appropriate parent without affecting collapse state
      if (parent.classList.contains('coded-hasmenu')) {
        parent.classList.add('active');
      } else if (up_parent.classList.contains('coded-hasmenu')) {
        up_parent.classList.add('active');
      } else if (last_parent.classList.contains('coded-hasmenu')) {
        last_parent.classList.add('active');
      }
    }
  }
}
