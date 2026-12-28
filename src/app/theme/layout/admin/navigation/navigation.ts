import { isPartnerAccount } from 'src/app/shared/model/partner';
import { Injectable } from '@angular/core';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';
import { BehaviorSubject } from 'rxjs';
import { REVIEW_ADMIN_ROLES } from 'src/app/shared/model/review.model';
import { menuUrls } from './active-menu-url';

export interface NavigationItem {
  id: string;
  title: string;
  type: 'item' | 'collapse' | 'group';
  icon?: string;
  url?: string;
  classes?: string;
  external?: boolean;
  target?: boolean;
  breadcrumbs?: boolean;
  children?: NavigationItem[];
  permissions?: string[]; // to manage permissions instead of roles
  adminOnly?: boolean;
  vendorOnly?: boolean;
  roles?: readonly string[];
  /** The red count beside the title: 'needsDates' is the products to renew or stop. */
  badge?: 'needsDates';
}

export interface Navigation extends NavigationItem {
  children?: NavigationItem[];
}

// Define permission constants
export const Permissions = {
  //home
  HomeView: 'Permissions.Home.View',
  // User permissions
  UsersView: 'Permissions.Users.View',
  UsersCreate: 'Permissions.Users.Create',
  UsersManage: 'Permissions.Users.ManageRoles',
  UsersEdit: 'Permissions.Users.Edit',
  UsersDelete: 'Permissions.Users.Delete',

  // Role permissions
  RolesView: 'Permissions.Roles.View',
  RolesCreate: 'Permissions.Roles.Create',
  RolesEdit: 'Permissions.Roles.Edit',
  RolesDelete: 'Permissions.Roles.Delete',

  // Trip permissions
  TripView: 'Permissions.Trip.View',
  TripCreate: 'Permissions.Trip.Create',
  TripEdit: 'Permissions.Trip.Edit',
  TripDelete: 'Permissions.Trip.Delete',

  // TripImage permissions
  TripImageView: 'Permissions.TripImage.View',
  TripImageCreate: 'Permissions.TripImage.Create',
  TripImageEdit: 'Permissions.TripImage.Edit',
  TripImageDelete: 'Permissions.TripImage.Delete',

  // TripReservation permissions
  TripReservationView: 'Permissions.TripReservation.View',
  TripReservationCreate: 'Permissions.TripReservation.Create',
  TripReservationEdit: 'Permissions.TripReservation.Edit',
  TripReservationDelete: 'Permissions.TripReservation.Delete',

  // ProgramSteps permissions
  ProgramStepsView: 'Permissions.ProgramSteps.View',
  ProgramStepsCreate: 'Permissions.ProgramSteps.Create',
  ProgramStepsEdit: 'Permissions.ProgramSteps.Edit',
  ProgramStepsDelete: 'Permissions.ProgramSteps.Delete',

  // BedType permissions
  BedTypeView: 'Permissions.BedType.View',
  BedTypeCreate: 'Permissions.BedType.Create',
  BedTypeEdit: 'Permissions.BedType.Edit',
  BedTypeDelete: 'Permissions.BedType.Delete',

  // Booking permissions
  BookingView: 'Permissions.Booking.View',
  BookingCreate: 'Permissions.Booking.Create',
  BookingEdit: 'Permissions.Booking.Edit',
  BookingDelete: 'Permissions.Booking.Delete',

  // Cart permissions
  CartView: 'Permissions.Cart.View',
  CartCreate: 'Permissions.Cart.Create',
  CartEdit: 'Permissions.Cart.Edit',
  CartDelete: 'Permissions.Cart.Delete',

  // City permissions
  CityView: 'Permissions.City.View',
  CityCreate: 'Permissions.City.Create',
  CityEdit: 'Permissions.City.Edit',
  CityDelete: 'Permissions.City.Delete',

  // Country permissions
  CountryView: 'Permissions.Country.View',
  CountryCreate: 'Permissions.Country.Create',
  CountryEdit: 'Permissions.Country.Edit',
  CountryDelete: 'Permissions.Country.Delete',

  // Company permissions
  CompanyView: 'Permissions.Company.View',
  CompanyCreate: 'Permissions.Company.Create',
  CompanyEdit: 'Permissions.Company.Edit',
  CompanyDelete: 'Permissions.Company.Delete',

  // Customers permissions
  CustomersView: 'Permissions.Customers.View',
  CustomersCreate: 'Permissions.Customers.Create',
  CustomersEdit: 'Permissions.Customers.Edit',
  CustomersDelete: 'Permissions.Customers.Delete',

  // Hotel permissions
  HotelView: 'Permissions.Hotel.View',
  HotelCreate: 'Permissions.Hotel.Create',
  HotelEdit: 'Permissions.Hotel.Edit',
  HotelDelete: 'Permissions.Hotel.Delete',

  // Rooms permissions
  RoomsView: 'Permissions.Rooms.View',
  RoomsCreate: 'Permissions.Rooms.Create',
  RoomsEdit: 'Permissions.Rooms.Edit',
  RoomsDelete: 'Permissions.Rooms.Delete',

  // Coupons permissions
  CouponsView: 'Permissions.Coupons.View',
  CouponsCreate: 'Permissions.Coupons.Create',
  CouponsEdit: 'Permissions.Coupons.Edit',
  CouponsDelete: 'Permissions.Coupons.Delete',

  // AD permissions (Advertising)
  ADView: 'Permissions.AD.View',
  ADCreate: 'Permissions.AD.Create',
  ADEdit: 'Permissions.AD.Edit',
  ADDelete: 'Permissions.AD.Delete',

  // CompanyWallet permissions
  CompanyWalletView: 'Permissions.CompanyWallet.View',
  CompanyWalletCreate: 'Permissions.CompanyWallet.Create',
  CompanyWalletEdit: 'Permissions.CompanyWallet.Edit',
  CompanyWalletDelete: 'Permissions.CompanyWallet.Delete',

  // RoomFeature permissions
  RoomFeatureView: 'Permissions.RoomFeature.View',
  RoomFeatureCreate: 'Permissions.RoomFeature.Create',
  RoomFeatureEdit: 'Permissions.RoomFeature.Edit',
  RoomFeatureDelete: 'Permissions.RoomFeature.Delete',

  // RoomGroup permissions
  RoomGroupView: 'Permissions.RoomGroup.View',
  RoomGroupCreate: 'Permissions.RoomGroup.Create',
  RoomGroupEdit: 'Permissions.RoomGroup.Edit',
  RoomGroupDelete: 'Permissions.RoomGroup.Delete',

  // ProgramStep permissions (مختلف عن ProgramSteps)
  ProgramStepView: 'Permissions.ProgramStep.View',
  ProgramStepCreate: 'Permissions.ProgramStep.Create',
  ProgramStepEdit: 'Permissions.ProgramStep.Edit',
  ProgramStepDelete: 'Permissions.ProgramStep.Delete',

  // Travel permissions (مختلف عن Trip)
  TravelView: 'Permissions.Travel.View',
  TravelCreate: 'Permissions.Travel.Create',
  TravelEdit: 'Permissions.Travel.Edit',
  TravelDelete: 'Permissions.Travel.Delete',

  // TravelReservation permissions (مختلف عن TripReservation)
  TravelReservationView: 'Permissions.TravelReservation.View',
  TravelReservationCreate: 'Permissions.TravelReservation.Create',
  TravelReservationEdit: 'Permissions.TravelReservation.Edit',
  TravelReservationDelete: 'Permissions.TravelReservation.Delete',

  // SalesAgency permissions
  SalesAgencyView: 'Permissions.SalesAgency.View',
  SalesAgencyCreate: 'Permissions.SalesAgency.Create',
  SalesAgencyEdit: 'Permissions.SalesAgency.Edit',
  SalesAgencyDelete: 'Permissions.SalesAgency.Delete',

  // VendorContract permissions
  VendorContractView: 'Permissions.VendorContract.View',
  VendorContractCreate: 'Permissions.VendorContract.Create',
  VendorContractEdit: 'Permissions.VendorContract.Edit',
  VendorContractDelete: 'Permissions.VendorContract.Delete',
  // Financial permissions
  FinancialView: 'Permissions.Financial.View',
  FinancialCreate: 'Permissions.Financial.Create',
  FinancialEdit: 'Permissions.Financial.Edit',
  FinancialDelete: 'Permissions.Financial.Delete',

  // Policy permissions
  PolicyView: 'Permissions.Policy.View',
  PolicyCreate: 'Permissions.Policy.Create',
  PolicyEdit: 'Permissions.Policy.Edit',
  PolicyDelete: 'Permissions.Policy.Delete',

  // Nationality permissions
  NationalityView: 'Permissions.Nationality.View',
  NationalityCreate: 'Permissions.Nationality.Create',
  NationalityEdit: 'Permissions.Nationality.Edit',
  NationalityDelete: 'Permissions.Nationality.Delete',

  // Hajj permissions
  HajjView: 'Permissions.Hajj.View',
  HajjCreate: 'Permissions.Hajj.Create',
  HajjEdit: 'Permissions.Hajj.Edit',
  HajjDelete: 'Permissions.Hajj.Delete',

  // HajjSegmants permissions
  HajjSegmantsView: 'Permissions.HajjSegmants.View',
  HajjSegmantsCreate: 'Permissions.HajjSegmants.Create',
  HajjSegmantsEdit: 'Permissions.HajjSegmants.Edit',
  HajjSegmantsDelete: 'Permissions.HajjSegmants.Delete',

  // OutingCategory permissions
  OutingCategoryView: 'Permissions.OutingCategory.View',
  OutingCategoryCreate: 'Permissions.OutingCategory.Create',
  OutingCategoryEdit: 'Permissions.OutingCategory.Edit',
  OutingCategoryDelete: 'Permissions.OutingCategory.Delete',

  // Outings permissions
  OutingsView: 'Permissions.Outings.View',
  OutingsCreate: 'Permissions.Outings.Create',
  OutingsEdit: 'Permissions.Outings.Edit',
  OutingsDelete: 'Permissions.Outings.Delete',

  // OutingFeature permissions
  OutingFeatureView: 'Permissions.OutingFeature.View',
  OutingFeatureCreate: 'Permissions.OutingFeature.Create',
  OutingFeatureEdit: 'Permissions.OutingFeature.Edit',
  OutingFeatureDelete: 'Permissions.OutingFeature.Delete',

  // OutingBooking permissions
  OutingBookingView: 'Permissions.OutingBooking.View',
  OutingBookingCreate: 'Permissions.OutingBooking.Create',
  OutingBookingEdit: 'Permissions.OutingBooking.Edit',
  OutingBookingDelete: 'Permissions.OutingBooking.Delete',
  // Wallet permissions
  WalletView: 'Permissions.Wallet.View',
  WalletCreate: 'Permissions.Wallet.Create',
  WalletEdit: 'Permissions.Wallet.Edit',
  WalletDelete: 'Permissions.Wallet.Delete',
  // scanner permissions
  ScannerView: 'Permissions.Scanner.View',
  ScannerCreate: 'Permissions.Scanner.Create',
  ScannerEdit: 'Permissions.Scanner.Edit',
  ScannerDelete: 'Permissions.Scanner.Delete',
  //notifications permissions
  NotificationsView: 'Permissions.Notification.View',
  NotificationsCreate: 'Permissions.Notification.Create',
  NotificationsEdit: 'Permissions.Notification.Edit',
  NotificationsDelete: 'Permissions.Notification.Delete',

  // Reports permissions
  ReportsView: 'Permissions.Reports.View',

  // Home content of the customer app (trust block + home icons)
  HomeContentView: 'Permissions.HomeContent.View',
  HomeContentEdit: 'Permissions.HomeContent.Edit',

  // Force update and maintenance switches of the customer app (Firebase Remote Config)
  AppVersionView: 'Permissions.AppVersion.View',
  AppVersionEdit: 'Permissions.AppVersion.Edit',

  // The in-app support chat (الدعم / الشات)
  SupportChatView: 'Permissions.SupportChat.View',
  SubscriptionsView: 'Permissions.Subscriptions.View',
  SupportChatReply: 'Permissions.SupportChat.Reply',

  // Trips Together: the customers' group chats (1 Dec 2026)
  TogetherView: 'Permissions.Together.View',
  TogetherModerate: 'Permissions.Together.Moderate',
  TogetherSettings: 'Permissions.Together.Settings',

  // «سجل العمليات»: the main admin's page (24 Dec 2026)
  OperationsLogView: 'Permissions.OperationsLog.View'
};

/** The analytics screens of the TRIPS Staff app. */
const STAFF_ANALYTICS = {
    id: 'staff-analytics',
    title: 'STAFF_UI.ANALYTICS',
    type: 'collapse',
    classes: 'nav-item',
    icon: 'fas fa-chart-pie',
    breadcrumbs: false,
    permissions: [Permissions.BookingView],
    // Vendors open their numbers from More ("My reports"), as in the app
    adminOnly: true,
    children: [
      {
        id: 'staff-analytics-growth',
        title: 'STAFF_UI.OVERVIEW',
        type: 'item',
        classes: 'nav-item',
        url: '/analytics/overview',
        icon: 'fas fa-chart-line',
        breadcrumbs: false,
        permissions: [Permissions.BookingView]
      },
      {
        id: 'staff-analytics-sales',
        title: 'STAFF_UI.SEARCH_AND_SALES',
        type: 'item',
        classes: 'nav-item',
        url: '/analytics/sales',
        icon: 'fas fa-magnifying-glass-chart',
        breadcrumbs: false,
        permissions: [Permissions.BookingView],
        adminOnly: true
      },
      {
        id: 'staff-analytics-custom',
        title: 'STAFF_UI.CUSTOM_TRIPS',
        type: 'item',
        classes: 'nav-item',
        url: '/analytics/custom-trips',
        icon: 'fas fa-compass',
        breadcrumbs: false,
        permissions: [Permissions.BookingView],
        adminOnly: true
      },
      {
        id: 'staff-analytics-customers',
        title: 'APP.ciTitle',
        type: 'item',
        classes: 'nav-item',
        url: '/analytics/customers',
        icon: 'fas fa-users-viewfinder',
        breadcrumbs: false,
        permissions: [Permissions.BookingView],
        adminOnly: true
      },
      // «المنتجات الأكثر مشاهدة» (12 Dec 2026)
      {
        id: 'staff-analytics-product-views',
        title: 'PV.tab',
        type: 'item',
        classes: 'nav-item',
        url: '/analytics/product-views',
        icon: 'fas fa-eye',
        breadcrumbs: false,
        permissions: [Permissions.BookingView],
        adminOnly: true
      },
      {
        id: 'staff-analytics-reports',
        title: 'STAFF_UI.REPORTS',
        type: 'item',
        classes: 'nav-item',
        url: '/analytics/reports',
        icon: 'fas fa-file-arrow-down',
        breadcrumbs: false,
        permissions: [Permissions.BookingView]
      }
    ]
  };

/** Content & Marketing: moved from More to the sidebar (admins); each screen keeps its own permission. */
const STAFF_MARKETING = {
  id: 'staff-marketing',
  title: 'APP.groupMarketing',
  type: 'collapse',
  classes: 'nav-item',
  icon: 'fas fa-bullhorn',
  breadcrumbs: false,
  adminOnly: true,
  children: [
    { id: 'mk-custom-requests', title: 'APP.customRequests', type: 'item', classes: 'nav-item', url: '/a/more/custom-requests', icon: 'fas fa-handshake', breadcrumbs: false, permissions: [Permissions.BookingView] },
    { id: 'mk-reviews', title: 'APP.reviews', type: 'item', classes: 'nav-item', url: '/a/more/reviews', icon: 'fas fa-star', breadcrumbs: false, permissions: [Permissions.CustomersView] },
    { id: 'mk-notifications', title: 'APP.notifications', type: 'item', classes: 'nav-item', url: '/a/more/notifications', icon: 'fas fa-bell', breadcrumbs: false, permissions: ['Permissions.Notification.View'] },
    { id: 'mk-emails', title: 'APP.emails', type: 'item', classes: 'nav-item', url: '/a/more/emails', icon: 'fas fa-envelope', breadcrumbs: false, permissions: ['Permissions.Email.View'] },
    { id: 'mk-search', title: 'APP.search', type: 'item', classes: 'nav-item', url: '/a/more/search', icon: 'fas fa-magnifying-glass', breadcrumbs: false, permissions: ['Permissions.Search.View'] },
    { id: 'mk-intel', title: 'MI.title', type: 'item', classes: 'nav-item', url: '/a/more/marketing-intel', icon: 'fas fa-chart-column', breadcrumbs: false, permissions: [Permissions.FinancialView] },
    { id: 'mk-site-visits', title: 'WEB.siteVisits', type: 'item', classes: 'nav-item', url: '/a/more/site-visits', icon: 'fas fa-globe', breadcrumbs: false, permissions: [Permissions.BookingView] },
    { id: 'mk-expiring', title: 'APP.expiring', type: 'item', classes: 'nav-item', url: '/a/products/expiring', icon: 'fas fa-clock', breadcrumbs: false, permissions: [Permissions.BookingView] }
  ]
};

/** The menu's groups as in TRIPS Staff (28 Nov 2026): analytics with the products, then support with the
 *  subscriptions; each opens and closes as a card. */
const STAFF_ANALYTICS_REPORTS = {
  ...STAFF_ANALYTICS,
  title: 'APP.groupAnalyticsReports',
  icon: 'fas fa-chart-column',
  children: [
    ...STAFF_ANALYTICS.children,
    {
      id: 'a-services',
      title: 'APP.tabProducts',
      type: 'item',
      classes: 'nav-item',
      url: '/a/services',
      icon: 'fas fa-layer-group',
      breadcrumbs: false,
      permissions: [Permissions.TravelCreate, Permissions.OutingsCreate, Permissions.HajjCreate, Permissions.HotelCreate, Permissions.BookingView],
      adminOnly: true
    }
  ]
};

/** «المطاعم» (11 Dec 2026): the restaurants, every restaurant's orders and the customers' complaints, for the Trips team. */
const STAFF_RESTAURANTS = {
  id: 'staff-restaurants',
  title: 'RC.menuGroup',
  type: 'collapse',
  classes: 'nav-item',
  icon: 'fas fa-utensils',
  breadcrumbs: false,
  adminOnly: true,
  children: [
    { id: 'rs-list', title: 'APP.restaurantsTitle', type: 'item', classes: 'nav-item', url: '/a/products/restaurants', icon: 'fas fa-utensils', breadcrumbs: false, permissions: [Permissions.BookingView] },
    { id: 'rs-orders', title: 'RD.restaurantsOrders', type: 'item', classes: 'nav-item', url: '/a/products/restaurants/orders', icon: 'fas fa-receipt', breadcrumbs: false, permissions: [Permissions.BookingView] },
    { id: 'rs-complaints', title: 'RC.title', type: 'item', classes: 'nav-item', url: '/a/products/restaurants/complaints', icon: 'fas fa-comment-dots', breadcrumbs: false, permissions: [Permissions.BookingView] },
    // «تقرير المطاعم» (20 Dec 2026): admins with the company permission, as the screen itself
    { id: 'rs-report', title: 'RREP.title', type: 'item', classes: 'nav-item', url: '/a/products/restaurants/report', icon: 'fas fa-table-list', breadcrumbs: false, permissions: [Permissions.CompanyCreate] }
  ]
};

const STAFF_SUPPORT_USERS = {
  id: 'staff-support-users',
  title: 'APP.groupSupportUsers',
  type: 'collapse',
  classes: 'nav-item',
  icon: 'fas fa-headset',
  breadcrumbs: false,
  adminOnly: true,
  children: [
    {
      id: 'a-support-chat',
      title: 'SUPPORT.navTitle',
      type: 'item',
      classes: 'nav-item',
      url: '/a/support-chat',
      icon: 'fas fa-comments',
      breadcrumbs: false,
      permissions: [Permissions.SupportChatView],
      adminOnly: true
    },
    {
      // Trips Together (1 Dec 2026): the numbers, groups, reports, audit and settings are tabs inside the page
      id: 'a-together',
      title: 'TOGETHER.navTitle',
      type: 'item',
      classes: 'nav-item',
      url: '/a/more/together',
      icon: 'fas fa-users',
      breadcrumbs: false,
      permissions: [Permissions.TogetherView],
      adminOnly: true
    },
    {
      id: 'a-together-reports',
      title: 'TOGETHER.navReports',
      type: 'item',
      classes: 'nav-item',
      url: '/a/more/together/reports',
      icon: 'fas fa-flag',
      breadcrumbs: false,
      permissions: [Permissions.TogetherView],
      adminOnly: true
    },
    {
      // «تحليلات الجروبات» (6 Dec 2026)
      id: 'a-together-analytics',
      title: 'TOGETHER.navAnalytics',
      type: 'item',
      classes: 'nav-item',
      url: '/a/more/together/analytics',
      icon: 'fas fa-chart-bar',
      breadcrumbs: false,
      permissions: [Permissions.TogetherView],
      adminOnly: true
    },
    {
      // «طلبات الشركات» (6 Dec 2026)
      id: 'a-together-companies',
      title: 'TOGETHER.navCompanies',
      type: 'item',
      classes: 'nav-item',
      url: '/a/more/together/companies',
      icon: 'fas fa-building',
      breadcrumbs: false,
      permissions: [Permissions.TogetherView],
      adminOnly: true
    },
    {
      // «سجل العمليات» (24 Dec 2026): what every admin and partner added, changed and deleted
      id: 'a-operations',
      title: 'OPS.title',
      type: 'item',
      classes: 'nav-item',
      url: '/a/more/operations',
      icon: 'fas fa-history',
      breadcrumbs: false,
      permissions: [Permissions.OperationsLogView],
      adminOnly: true
    },
    {
      // «ترجمة الأبلكيشن» (25 Dec 2026): the English the customers see in the app
      id: 'a-translations',
      title: 'TRN.title',
      type: 'item',
      classes: 'nav-item',
      url: '/a/more/translations',
      icon: 'fas fa-language',
      breadcrumbs: false,
      permissions: [Permissions.TravelView],
      adminOnly: true
    },
    {
      id: 'a-subscriptions',
      title: 'SUB.title',
      type: 'item',
      classes: 'nav-item',
      url: '/a/more/subscriptions',
      icon: 'fas fa-file-invoice-dollar',
      breadcrumbs: false,
      permissions: [Permissions.SubscriptionsView],
      adminOnly: true
    }
  ]
};

/** The dashboard menu before the TRIPS Staff tabs; shown under "Old screens" so no screen is lost. */
const LegacyItems = [
  {
    id: 'default',
    title: 'Home',
    type: 'item',
    classes: 'nav-item',
    url: '/default',
    icon: 'fas fa-house',
    breadcrumbs: false,
    permissions: [Permissions.UsersView] // Everyone can access home
  },

  {
    id: 'customers',
    title: 'Customers',
    type: 'item',
    classes: 'nav-item',
    url: '/customers',
    icon: 'fas fa-user-group',
    breadcrumbs: false,
    permissions: [Permissions.CustomersCreate]
  },
  {
    id: 'customer-analytics',
    title: 'Customer Analytics',
    type: 'item',
    classes: 'nav-item',
    url: '/customer-analytics',
    icon: 'fas fa-chart-line',
    breadcrumbs: false,
    permissions: [Permissions.CustomersCreate]
  },
  {
    id: 'vendors',
    title: 'Vendors',
    type: 'item',
    classes: 'nav-item',
    url: '/vendors',
    icon: 'fas fa-store',
    permissions: [Permissions.CompanyCreate]
  },
  {
    id: 'vendor-settlements',
    title: 'Vendor Settlements',
    type: 'item',
    classes: 'nav-item',
    url: '/vendor-settlements',
    icon: 'fas fa-file-invoice-dollar',
    breadcrumbs: false,
    permissions: [Permissions.CompanyCreate]
  },
  {
    id: 'overallReservations',
    title: 'Reservations',
    type: 'item',
    classes: 'nav-item',
    url: '/all-reservations',
    icon: 'fas fa-calendar-check',
    breadcrumbs: false,
    permissions: [Permissions.BookingView, Permissions.OutingBookingView, Permissions.TravelReservationView]
  },
  {
    id: 'hotels',
    title: 'Hotels',
    type: 'item',
    classes: 'nav-item',
    url: '/hotels',
    icon: 'fas fa-hotel',
    breadcrumbs: false,
    permissions: [Permissions.HotelCreate]
  },
  {
    id: 'rooms',
    title: 'Rooms',
    type: 'item',
    classes: 'nav-item',
    url: '/hotel-rooms',
    icon: 'fas fa-bed',
    breadcrumbs: false,
    permissions: [Permissions.RoomsCreate]
  },
  {
    id: 'Manasik',
    title: 'Manasik',
    type: 'collapse',
    classes: 'nav-item',
    icon: 'fas fa-solid fa-kaaba',
    breadcrumbs: false,
    permissions: [Permissions.HajjCreate],
    children: [
      {
        id: 'hajj',
        title: 'hajj',
        type: 'item',
        classes: 'nav-item',
        url: '/hajj',
        icon: 'fas fa-solid fa-kaaba',
        breadcrumbs: false,
        permissions: [Permissions.HajjCreate]
      },
      {
        id: 'ummrah',
        title: 'ummrah',
        type: 'item',
        classes: 'nav-item',
        url: '/ummrah',
        icon: 'fas fa-solid fa-mosque',
        breadcrumbs: false,
        permissions: [Permissions.HajjCreate]
      } ,
      {
        id: 'hajjCategory',
        title: 'hajj Category',
        type: 'item',
        classes: 'nav-item',
        url: '/hajj-category',
        icon: 'fas fa-solid fa-folder-tree',
        breadcrumbs: false,
        permissions: [Permissions.HajjCreate]
      } 
    ]
  },
  {
    id: 'travels',
    title: 'Travels',
    type: 'item',
    classes: 'nav-item',
    url: '/travels',
    icon: 'fas fa-plane-departure',
    breadcrumbs: false,
    permissions: [Permissions.TravelCreate]
  },
  {
    id: 'custom-trips',
    title: 'Custom Trips',
    type: 'collapse',
    classes: 'nav-item',
    icon: 'fas fa-suitcase-rolling',
    breadcrumbs: false,
    permissions: [],
    children: [
      {
        id: 'custom-trip-requests',
        title: 'Trip Requests',
        type: 'item',
        classes: 'nav-item',
        url: '/custom-trip-requests',
        icon: 'fas fa-envelope-open-text',
        breadcrumbs: false,
        permissions: [],
        vendorOnly: true
      },
      {
        id: 'custom-trip-my-offers',
        title: 'My Offers',
        type: 'item',
        classes: 'nav-item',
        url: '/custom-trip-my-offers',
        icon: 'fas fa-hand-holding-dollar',
        breadcrumbs: false,
        permissions: [],
        vendorOnly: true
      },
      {
        id: 'admin-custom-trip-requests',
        title: 'All Requests',
        type: 'item',
        classes: 'nav-item',
        url: '/admin-custom-trip-requests',
        icon: 'fas fa-chart-simple',
        breadcrumbs: false,
        permissions: [],
        adminOnly: true
      },
      {
        id: 'custom-trip-settings',
        title: 'Settings',
        type: 'item',
        classes: 'nav-item',
        url: '/custom-trip-settings',
        icon: 'fas fa-gear',
        breadcrumbs: false,
        permissions: [],
        adminOnly: true
      }
    ]
  },
  {
    id: 'Outing',
    title: 'Outing',
    type: 'collapse',
    classes: 'nav-item',
    icon: 'fas fa-solid fa-peace',
    breadcrumbs: false,
    permissions: [Permissions.TravelCreate],
    children: [
      // --- 1. New 'Settings' Collapse Item (Child of Outing) ---
      {
        id: 'OutingSettings',
        title: 'Settings',
        type: 'collapse', // It will be a sub-collapse
        classes: 'nav-item',
        icon: 'fas fa-solid fa-gears', // Settings icon
        breadcrumbs: false,
        permissions: [Permissions.OutingCategoryCreate, Permissions.OutingFeatureCreate],
        children: [
          {
            id: 'outing-category-A', // Changed ID to distinguish the first category item
            title: 'Category',
            type: 'item',
            classes: 'nav-item',
            url: '/outing-category',
            icon: 'fas fa-solid fa-star-half-stroke',
            breadcrumbs: false,
            permissions: [Permissions.OutingCategoryCreate]
          },
          // Assuming this was the 'featuries' you mentioned, I'll keep the second item here.
          {
            id: 'outing-category-B', // Changed ID to distinguish the second category/features item
            title: 'Features', // Renamed title to 'Features' based on your request
            type: 'item',
            classes: 'nav-item',
            url: '/outing-features', // Assuming a different URL for features, adjust if needed
            icon: 'fas fa-solid fa-list-check', // Features icon
            breadcrumbs: false,
            permissions: [Permissions.OutingFeatureCreate]
          },
          // Assuming this was the 'featuries' you mentioned, I'll keep the second item here.
          {
            id: 'outing-category-B', // Changed ID to distinguish the second category/features item
            title: 'Branches', // Renamed title to 'Features' based on your request
            type: 'item',
            classes: 'nav-item',
            url: '/outing-branches', // Assuming a different URL for features, adjust if needed
            icon: 'fas fa-solid fa-code-branch', // Features icon
            breadcrumbs: false,
            permissions: [Permissions.OutingFeatureCreate]
          }
        ]
      },
      // --- 2. 'Management' Item (Direct Child of Outing) ---
      {
        id: 'outing-management',
        title: 'Management',
        type: 'item',
        classes: 'nav-item',
        url: '/outing',
        icon: 'fas fa-solid fa-table',
        breadcrumbs: false,
        permissions: [Permissions.OutingsCreate]
      }
    ]
  },

  {
    id: 'reviews',
    title: 'REVIEWS.TITLE',
    type: 'item',
    classes: 'nav-item',
    url: '/reviews',
    icon: 'fas fa-star-half-stroke',
    breadcrumbs: false,
    roles: REVIEW_ADMIN_ROLES
  },
  {
    id: 'transactions',
    title: 'transactions',
    type: 'collapse',
    classes: 'nav-item',
    icon: 'fas fa-solid fa-money-bill-trend-up',
    breadcrumbs: false,
    permissions: [Permissions.WalletView],
    children: [
      {
        id: 'transactions',
        title: 'charge Transaction',
        type: 'item',
        classes: 'nav-item fs-5',
        url: '/chargeTransaction',
        icon: 'fas fa-solid fa-arrows-spin',
        breadcrumbs: true,
        permissions: [Permissions.WalletView]
      },
      {
        id: 'transactions',
        title: 'wallet transactions',
        type: 'item',
        classes: 'nav-item fs-5',
        url: '/walletTransactions',
        icon: 'fas fa-solid fa-check',
        breadcrumbs: true,
        permissions: [Permissions.WalletView]
      }
    ]
  },
  {
    id: 'coupons',
    title: 'coupons',
    type: 'collapse',
    classes: 'nav-item',
    icon: 'fa-solid fa-ticket',
    breadcrumbs: false,
    permissions: [Permissions.CouponsCreate],
    children: [
      {
        id: 'coupons',
        title: 'all coupons',
        type: 'item',
        classes: 'nav-item',
        url: '/coupons',
        icon: 'fa-solid fa-ticket',
        breadcrumbs: false,
        permissions: [Permissions.CouponsCreate]
      },
      {
        id: 'coupons',
        title: 'used coupons',
        type: 'item',
        classes: 'nav-item',
        url: '/used-coupons',
        icon: 'fa-solid fa-square-check',
        breadcrumbs: false,
        permissions: [Permissions.CouponsCreate]
      },
      {
        id: 'coupon-settings',
        title: 'coupon settings',
        type: 'item',
        classes: 'nav-item',
        url: '/coupon-settings',
        icon: 'fa-solid fa-gear',
        breadcrumbs: false,
        permissions: [Permissions.CouponsCreate]
      }
    ]
  },
  {
    id: 'emails',
    title: 'emails',
    type: 'item',
    classes: 'nav-item',
    url: '/emails',
    icon: 'fa-solid fa-envelope',
    breadcrumbs: false,
    permissions: [Permissions.CouponsCreate]
  },
  {
    id: 'reports',
    title: 'Reports',
    type: 'collapse',
    classes: 'nav-item',
    icon: 'fas fa-chart-bar',
    breadcrumbs: false,
    permissions: [],
    children: [
      {
        id: 'outing-reports',
        title: 'Outing Reports',
        type: 'item',
        classes: 'nav-item',
        url: '/reports/outing',
        icon: 'fas fa-solid fa-peace',
        breadcrumbs: false,
        permissions: []
      },
      {
        id: 'travel-reports',
        title: 'Travel Reports',
        type: 'item',
        classes: 'nav-item',
        url: '/reports/travel',
        icon: 'fas fa-plane-departure',
        breadcrumbs: false,
        permissions: []
      },
      {
        id: 'hotel-reports',
        title: 'Hotel Reports',
        type: 'item',
        classes: 'nav-item',
        url: '/reports/hotel',
        icon: 'fas fa-hotel',
        breadcrumbs: false,
        permissions: []
      },
      {
        id: 'hajj-reports',
        title: 'Manasik Reports',
        type: 'item',
        classes: 'nav-item',
        url: '/reports/hajj',
        icon: 'fas fa-solid fa-kaaba',
        breadcrumbs: false,
        permissions: []
      }
    ]
  },

  {
    id: 'settings',
    title: 'Settings',
    type: 'group',
    icon: 'fas fa-gear',
    permissions: [], // Parent will show if any child is visible
    children: [
      {
        id: 'users',
        title: 'Users',
        type: 'item',
        classes: 'nav-item',
        url: '/users',
        icon: 'fas fa-user-cog',
        breadcrumbs: false,
        permissions: [Permissions.UsersView]
      },
      {
        id: 'roles',
        title: 'Roles',
        type: 'item',
        classes: 'nav-item',
        url: '/roles',
        icon: 'fas fa-user-shield',
        breadcrumbs: false,
        permissions: [Permissions.RolesCreate]
      },
      {
        id: 'mobSideBar',
        title: 'Mobile Side Bar',
        type: 'item',
        classes: 'nav-item',
        url: '/mobile-sidebar',
        icon: 'fas fa-solid fa-sliders',
        breadcrumbs: false,
        permissions: [Permissions.VendorContractView]
      },
      {
        id: 'VendorContracts',
        title: 'Vendor Contracts',
        type: 'item',
        classes: 'nav-item',
        url: '/all-Vendor-Contracts',
        icon: 'fa-solid fa-file-contract',
        breadcrumbs: false,
        permissions: [Permissions.VendorContractView]
      },
      {
        id: 'countries',
        title: 'Countries',
        type: 'item',
        classes: 'nav-item',
        url: '/countries',
        icon: 'fas fa-globe',
        breadcrumbs: false,
        permissions: [Permissions.CountryCreate]
      },
      {
        id: 'nationalities',
        title: 'nationalities',
        type: 'item',
        classes: 'nav-item',
        url: '/nationalities',
        icon: 'fa-solid fa-earth-africa',
        breadcrumbs: false,
        permissions: [Permissions.CountryCreate]
      },
      {
        id: 'city',
        title: 'Cities',
        type: 'item',
        classes: 'nav-item',
        url: '/cities',
        icon: 'fas fa-city',
        breadcrumbs: false,
        permissions: [Permissions.CityCreate]
      },
      {
        id: 'bed-type',
        title: 'Bed Type',
        type: 'item',
        classes: 'nav-item',
        url: '/bed-types',
        icon: 'fas fa-couch',
        breadcrumbs: false,
        permissions: [Permissions.BedTypeCreate]
      },
      {
        id: 'room-type',
        title: 'Room Type',
        type: 'item',
        classes: 'nav-item',
        url: '/room-types',
        icon: 'fas fa-door-open',
        breadcrumbs: false,
        permissions: [Permissions.CountryCreate] // Assuming room types fall under room management
      },
      {
        id: 'room-features',
        title: 'Room Features',
        type: 'item',
        classes: 'nav-item',
        url: '/room-features',
        icon: 'fas fa-tools',
        breadcrumbs: false,
        permissions: [Permissions.CountryCreate] // Assuming room features fall under room management
      },

      {
        id: 'trip-stars',
        title: 'TripStar.title',
        type: 'item',
        classes: 'nav-item',
        url: '/trip-stars',
        icon: 'fa-solid fa-star',
        breadcrumbs: false,
        permissions: [Permissions.ADView]
      },
      {
        id: 'Sales-Agencies',
        title: 'Sales Agencies',
        type: 'item',
        classes: 'nav-item',
        url: '/Sales-Agencies',
        icon: 'fa-solid fa-handshake',
        breadcrumbs: false,
        permissions: [Permissions.SalesAgencyCreate]
      },
      {
        id: 'mobile-policy',
        title: 'mobile policy',
        type: 'item',
        classes: 'nav-item',
        url: '/mobile-policy',
        icon: 'fa-solid fa-square-poll-horizontal',
        breadcrumbs: false,
        permissions: [Permissions.SalesAgencyCreate]
      },
      {
        id: 'bonus-settings',
        title: 'bonus settings',
        type: 'item',
        classes: 'nav-item',
        url: '/bonus-settings',
        icon: 'fa-solid fa-gift',
        breadcrumbs: false,
        permissions: [Permissions.CouponsCreate]
      },
      {
        id: 'financial-settings',
        title: 'financial settings',
        type: 'item',
        classes: 'nav-item',
        url: '/financial-settings',
        icon: 'fa-solid fa-coins',
        breadcrumbs: false,
        permissions: [Permissions.SalesAgencyCreate]
      },
      {
        id: 'commission-policies',
        title: 'Commission Policies',
        type: 'item',
        classes: 'nav-item',
        url: '/commission-policies',
        icon: 'fa-solid fa-file-invoice-dollar',
        breadcrumbs: false,
        permissions: [Permissions.SalesAgencyCreate]
      },
      {
        id: 'home-content',
        title: 'home content',
        type: 'item',
        classes: 'nav-item',
        url: '/home-content',
        icon: 'fa-solid fa-mobile-screen',
        breadcrumbs: false,
        permissions: [Permissions.HomeContentView]
      },
      {
        id: 'app-version',
        title: 'app version',
        type: 'item',
        classes: 'nav-item',
        url: '/app-version',
        icon: 'fa-solid fa-arrows-rotate',
        breadcrumbs: false,
        permissions: [Permissions.AppVersionView]
      },
      {
        id: 'scanner',
        title: 'scanner',
        type: 'item',
        classes: 'nav-item',
        url: '/scanner',
        icon: 'fas fa-qrcode',
        breadcrumbs: false,
        permissions: [Permissions.ScannerView]
      },
      {
        id: 'notifications',
        title: 'notifications',
        type: 'item',
        classes: 'nav-item',
        url: '/notifications',
        icon: 'fas fa-solid fa-bell',
        breadcrumbs: false,
        permissions: [Permissions.NotificationsView]
      },
      {
        id: 'room-groups',
        title: 'room groups',
        type: 'item',
        classes: 'nav-item space',
        url: '/room-groups',
        icon: 'fas fa-tags',
        breadcrumbs: false,
        permissions: [Permissions.RoomGroupCreate] // Assuming room groups fall under room management
      }
    ]
  }
];

/**
 * The menu of the TRIPS Staff app (its bottom tabs): admins get Home, Bookings, Analytics, Services and More;
 * vendors get Home, My bookings, Scanner, My products and More. The older dashboard screens are listed under
 * "Old screens" on the More page (legacyScreens below).
 */
const NavigationItems = [
  // First of all (28 Dec 2026, the owner): products customers still see whose dates are over
  {
    id: 'a-needs-dates',
    title: 'NEEDSDATES.title',
    type: 'item',
    classes: 'nav-item',
    url: '/a/products/needs-dates',
    icon: 'fas fa-calendar-xmark',
    breadcrumbs: false,
    permissions: [Permissions.TravelView, Permissions.OutingsView, Permissions.HajjView, Permissions.CompanyView],
    adminOnly: true,
    badge: 'needsDates'
  },
  {
    id: 'default',
    title: 'APP.tabHome',
    type: 'item',
    classes: 'nav-item',
    url: '/default',
    icon: 'fas fa-house',
    breadcrumbs: false,
    permissions: [Permissions.UsersView]
  },
  {
    id: 'a-bookings',
    title: 'APP.tabBookings',
    type: 'item',
    classes: 'nav-item',
    url: '/a/bookings',
    icon: 'fas fa-ticket',
    breadcrumbs: false,
    permissions: [Permissions.BookingView],
    adminOnly: true
  },
  {
    id: 'v-bookings',
    title: 'APP.tabMyBookings',
    type: 'item',
    classes: 'nav-item',
    url: '/v/bookings',
    icon: 'fas fa-ticket',
    breadcrumbs: false,
    permissions: [Permissions.BookingView],
    vendorOnly: true
  },
  {
    id: 'v-scanner',
    title: 'APP.tabScanner',
    type: 'item',
    classes: 'nav-item',
    url: '/v/scanner',
    icon: 'fas fa-qrcode',
    breadcrumbs: false,
    permissions: [Permissions.ScannerView]
  },
  STAFF_ANALYTICS_REPORTS,
  {
    id: 'v-products',
    title: 'APP.tabMyProducts',
    type: 'item',
    classes: 'nav-item',
    url: '/v/products',
    icon: 'fas fa-layer-group',
    breadcrumbs: false,
    permissions: [Permissions.BookingView],
    vendorOnly: true
  },
  STAFF_RESTAURANTS,
  STAFF_SUPPORT_USERS,
  STAFF_MARKETING,
  // «عجلة الحظ» of the customer app (3 Dec 2026): the coupons' permission
  {
    id: 'a-lucky-wheel',
    title: 'WHEEL.title',
    type: 'item',
    classes: 'nav-item',
    url: '/a/more/lucky-wheel',
    icon: 'fas fa-dharmachakra',
    breadcrumbs: false,
    permissions: [Permissions.CouponsView],
    adminOnly: true
  },
  // Opening a new market (Saudi Arabia) to customers (2 Dec 2026): admins only
  {
    id: 'a-market-launch',
    title: 'LAUNCH.title',
    type: 'item',
    classes: 'nav-item',
    url: '/a/more/market-launch',
    icon: 'fas fa-rocket',
    breadcrumbs: false,
    permissions: [Permissions.UsersView],
    adminOnly: true
  },
  {
    id: 'a-more',
    title: 'APP.tabMore',
    type: 'item',
    classes: 'nav-item',
    url: '/a/more',
    icon: 'fas fa-grip',
    breadcrumbs: false,
    permissions: [Permissions.UsersView],
    adminOnly: true
  },
  {
    id: 'v-more',
    title: 'APP.tabMore',
    type: 'item',
    classes: 'nav-item',
    url: '/v/more',
    icon: 'fas fa-grip',
    breadcrumbs: false,
    permissions: [Permissions.BookingView],
    vendorOnly: true
  }
];

/** Every address in the menu, so an item can tell when a closer one is open. */
export const MENU_URLS: readonly string[] = menuUrls(NavigationItems as any[]);

@Injectable()
export class NavigationItem {
  private navigationSubject = new BehaviorSubject<any>([]);
  public navigation$ = this.navigationSubject.asObservable();

  constructor(private _configService: ConfigureService) {
    setTimeout(() => {
      this.refreshNavigation();
    }, 0);

    this._configService.userState$.subscribe(() => {
      setTimeout(() => {
        this.refreshNavigation();
      }, 0);
    });
  }
  refreshNavigation() {
    const navigation = this.getFilteredNavigation();
    this.navigationSubject.next(navigation);
  }
  /** The dashboard's screens from before the TRIPS Staff layout, filtered like the menu, for More → Old screens. */
  legacyScreens(): any[] {
    return this.getFilteredNavigation(LegacyItems.filter((i: any) => i.id !== 'default'));
  }

  private getFilteredNavigation(source: any[] = NavigationItems) {
    const userPermissions = this._configService.userPermissions();
    const user = this._configService.User();
    const userRoles = this._configService.userRoles();
    const isVendor = isPartnerAccount(userRoles, user?.companyId);
    console.log('User Permissions:....................', userPermissions);
    if (!user || !userPermissions) {
      return [];
    }

    let navigation = JSON.parse(JSON.stringify(source));

    const filterItems = (items) => {
      return items.filter((item) => {
        if (userPermissions.length === 0 && !item.roles) return false;
        if (item.roles && !userRoles.some((role: string) => item.roles.includes(role))) return false;
        if (item.vendorOnly && !isVendor) {
          return false;
        }
        if (item.adminOnly && isVendor) {
          return false;
        }

        // Debug للـ Settings
        if (item.id === 'settings') {
          console.log('🔧 Settings item check:');
          console.log('📁 Has children:', item.children?.length || 0);
        }

        if (item.children && item.children.length > 0) {
          item.children = filterItems(item.children);
          console.log(`📂 "${item.id}" children after filter:`, item.children.length);

          if (item.id === 'settings') {
            console.log('🔧 Settings final decision:', item.children.length > 0);
            console.log(
              '🔧 Settings children IDs:',
              item.children.map((c) => c.id)
            );
          }

          return item.children.length > 0;
        }

        if (['bed-type', 'room-type', 'room-features'].includes(item.id)) {
          console.log(`🔍 Checking item: ${item.id}`);
          console.log('📋 Required permissions:', item.permissions);
          console.log('👤 User permissions:', userPermissions);

          if (item.permissions && item.permissions.length > 0) {
            const hasPermission = item.permissions.some((permission) => {
              const found = userPermissions.includes(permission);
              console.log(`🔐 Permission "${permission}" found: ${found}`);
              return found;
            });
            console.log(`✅ Item "${item.id}" has access: ${hasPermission}`);
            return hasPermission;
          }
        }

        if (item.permissions && item.permissions.length > 0) {
          return item.permissions.some((permission) => userPermissions.includes(permission));
        }
        return true;
      });
    };

    navigation = filterItems(navigation);

    console.log('🎯 Final navigation result:', navigation);
    console.log(
      '🎯 Settings in final result:',
      navigation.find((item) => item.id === 'settings')
    );

    return navigation;
  }

  get() {
    return this.navigationSubject.value;
  }
}
