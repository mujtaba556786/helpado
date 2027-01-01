sap.ui.define([
    "sap/m/MessageToast",
    "helphub/config",
    "sap/ui/core/format/DateFormat",
    "helphub/model/ServiceConstants",
    "helphub/model/RelativeTime",
    "helphub/model/PersonName",
    "helphub/model/ApiError"
], function (MessageToast, Config, DateFormat, ServiceConstants, RelativeTime, PersonName, ApiError) {
    "use strict";

    var API_BASE = Config.API_BASE;

    return {

        /**
         * A helper's categories are stored as the raw comma-joined API keys
         * ("Transport,Gardening"), and a booking copies that string. Rendered
         * straight from the model it showed exactly that — no space, and in
         * English in every locale. Split, localise each name through its
         * ServiceConstants i18n key (unknown names pass through), rejoin.
         */
        formatServiceList: function (sList) {
            if (!sList) { return ""; }
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            return String(sList).split(",").map(function (sName) {
                var sTrim = sName.trim();
                if (!sTrim) { return ""; }
                var oSvc = ServiceConstants.find(function (o) { return o.name === sTrim; });
                return oSvc ? (oBundle.getText(oSvc.key) || sTrim) : sTrim;
            }).filter(Boolean).join(", ");
        },

        // Compute average rating (rounded to 1 dp) from a reviews array; returns null for empty input.
        _computeAvgRating: function(aReviews) {
            if (!aReviews || !aReviews.length) { return null; }
            var fSum = aReviews.reduce(function(s, r) { return s + (r.stars || 0); }, 0);
            return Math.round((fSum / aReviews.length) * 10) / 10;
        },

        // Fetch ratings for a provider and update both the reviews list and header rating.
        // Rating is set before reviews so the expression binding updates even if _formatReviews throws.
        _loadProfileRatings: function(sProviderId) {
            var oModel = this.getModel("appData");
            fetch(API_BASE + "/api/providers/" + encodeURIComponent(sProviderId) + "/ratings")
                .then(function(r) { return r.json(); })
                .then(function(oData) {
                    if (!oData.success) return;
                    var aReviews = oData.ratings || [];
                    var fAvg = this._computeAvgRating(aReviews);
                    // No reviews means no rating, whatever the stored number says.
                    oModel.setProperty("/selectedProfile/rating", fAvg);
                    oModel.setProperty("/selectedProfile/review_count", aReviews.length);
                    this._refreshRateDisplay();
                    oModel.setProperty("/selectedProfile/reviews", this._formatReviews(aReviews));
                }.bind(this))
                .catch(function() {});
        },

        // Shared helper — exposed as this.this._formatReviews() so other mixins can use it
        _formatReviews: function(aRatings) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            return (aRatings || []).map(function(r) {
                var sName     = r.reviewer_name ? PersonName.label(r.reviewer_name, oBundle) : "Anonymous";
                var sInitials = r.reviewer_name
                    ? PersonName.initials(r.reviewer_name)   // a deleted account has none: the avatar shows a figure
                    : "AN";

                return Object.assign({}, r, {
                    reviewer_name:      sName,
                    reviewer_initials:  sInitials,
                    created_at_relative: RelativeTime.format(oBundle, r.created_at, 30)
                });
            });
        },

        onViewProfile: function(oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;

            var oProvider = Object.assign({}, oCtx.getObject());
            if (oProvider.name && !oProvider.initials) {
                oProvider.initials = oProvider.name
                    .split(" ").map(function(p) { return p[0]; })
                    .join("").substring(0, 2).toUpperCase();
            }
            // Resolve photo URLs — relative paths, and localhost URLs from local dev uploads
            if (oProvider.photo) {
                if (oProvider.photo.indexOf("://") === -1) {
                    oProvider.photo = API_BASE + oProvider.photo;
                } else if (oProvider.photo.indexOf("localhost") !== -1 || oProvider.photo.indexOf("127.0.0.1") !== -1) {
                    try { oProvider.photo = API_BASE + new URL(oProvider.photo).pathname; } catch(e) { oProvider.photo = ""; }
                }
            }

            // Normalise any embedded mock reviews (format: {user, stars, comment})
            // so the dialog has something to show while the API fetch is in-flight.
            var aEmbedded = (oProvider.reviews || []).map(function(r) {
                var sName = r.reviewer_name || r.user || "Anonymous";
                var sInitials = sName.split(" ")
                    .map(function(p) { return p[0] || ""; })
                    .join("").substring(0, 2).toUpperCase() || "?";
                return {
                    reviewer_name:     sName,
                    reviewer_initials: sInitials,
                    stars:             r.stars || 0,
                    comment:           r.comment || "",
                    created_at_relative: r.created_at_relative || ""
                };
            });
            oProvider.reviews = aEmbedded;

            var oModel = this.getModel("appData");
            oModel.setProperty("/selectedProfile", oProvider);
            this._trackRecentlyViewed(oProvider);

            this._resetRatingForm();

            this._setRatingEligibility();
            this._getProfileDialog().then(function(oDialog) { oDialog.open(); }.bind(this));
            this._loadProfileRatings(oProvider.id);
        },

        // The star value lives in the model (see RatingDialog.fragment.xml); the
        // comment is still read from the TextArea.
        onPickRatingStar: function(oEvent) {
            var iStar = parseInt(oEvent.getSource().data("star"), 10);
            this.getModel("appData").setProperty("/newRating", iStar);
        },

        _resetRatingForm: function() {
            this.getModel("appData").setProperty("/newRating", 0);
            var oComment = this.byId("newRatingComment");
            if (oComment) oComment.setValue("");
        },

        onSubmitRating: function() {
            var oModel   = this.getModel("appData");
            var oComment = this.byId("newRatingComment");
            var iStars   = oModel.getProperty("/newRating") || 0;

            if (!iStars || iStars < 1) {
                MessageToast.show(this.getOwnerComponent().getModel("i18n").getResourceBundle().getText("ratingErrNoStars"));
                return;
            }

            var sProviderId = oModel.getProperty("/selectedProfile/id");
            var sUserId     = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            var sName       = oModel.getProperty("/user/name") || "Anonymous";
            var sComment    = oComment ? oComment.getValue().trim() : "";

            fetch(API_BASE + "/api/ratings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    provider_id:   sProviderId,
                    user_id:       sUserId,
                    reviewer_name: sName,
                    stars:         iStars,
                    comment:       sComment
                })
            })
            .then(function(r) { return r.json(); })
            .then(function(oData) {
                if (oData.success) {
                    MessageToast.show(this.getOwnerComponent().getModel("i18n").getResourceBundle().getText("ratingSubmitted"));
                    this._resetRatingForm();
                    this.onCloseRatingDialog();
                    // Reviews are public at once; the booking now offers to change it.
                    this._loadSchedule();
                    var sId = oModel.getProperty("/selectedProfile/id");
                    this._loadProfileRatings(sId);
                } else {
                    MessageToast.show(ApiError.text(this.getOwnerComponent().getModel("i18n").getResourceBundle(), oData, "ratingSubmitFailed"));
                }
            }.bind(this))
            .catch(function() { MessageToast.show(this.getOwnerComponent().getModel("i18n").getResourceBundle().getText("errNoServer")); });
        },

        onOpenMyProfile: function() {
            var oModel = this.getModel("appData");
            var oUser  = oModel.getProperty("/user") || {};
            var oProfile = Object.assign({}, oUser);

            if (oProfile.name && !oProfile.initials) {
                oProfile.initials = oProfile.name
                    .split(" ").map(function(p) { return p[0]; })
                    .join("").substring(0, 2).toUpperCase();
            }
            // My own record keeps the services as a list, everyone else's as text.
            oProfile.serviceType = oProfile.serviceType || (oProfile.serviceCategories || []).join(",");
            oProfile.reviews = oProfile.reviews || [];
            oProfile.rating  = oProfile.rating  || null;

            // Flatten nested address object into a plain city string so the
            // profile dialog's {appData>/selectedProfile/city} binding works.
            if (!oProfile.city && oProfile.address && oProfile.address.city) {
                oProfile.city = oProfile.address.city;
            }

            oModel.setProperty("/selectedProfile", oProfile);

            this._resetRatingForm();

            this._setRatingEligibility();
            this._getProfileDialog().then(function(oDialog) { oDialog.open(); }.bind(this));

            if (oProfile.id) {
                this._loadProfileRatings(oProfile.id);
            }
        },

        onEditProfileFromDialog: function() {
            var that = this;
            this._getProfileDialog().then(function(d) {
                d.close();
                that.onEditProfile();
            });
        },

        onViewBookingProfile: function(oEvent) {
            // getBindingContext propagates up the tree automatically — no fragile getParent() chain
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;
            var oBooking = oCtx.getObject();
            var sProviderId = oBooking.provider_id;
            if (!sProviderId) { MessageToast.show(this.getOwnerComponent().getModel("i18n").getResourceBundle().getText("providerNotFound")); return; }

            var oModel = this.getModel("appData");
            // If the user is the provider of this booking, open their own profile
            if (String(sProviderId) === String(oModel.getProperty("/user/id"))) {
                this.onOpenMyProfile();
                return;
            }

            var aProviders = oModel.getProperty("/providers") || [];
            var oKnown = aProviders.filter(function(p) { return String(p.id) === String(sProviderId); })[0];

            // Build profile — use full providers-list data if available (has bio, rate, years, etc.)
            var oProfile = oKnown
                ? Object.assign({}, oKnown, { reviews: [] })
                : {
                    id:          sProviderId,
                    name:        PersonName.label(oBooking.provider_name, this.getOwnerComponent().getModel("i18n").getResourceBundle()),
                    serviceType: oBooking.service || "",
                    reviews:     []
                  };

            if (!oProfile.initials && oProfile.name) {
                oProfile.initials = oProfile.name
                    .split(" ").map(function(p) { return p[0]; })
                    .join("").substring(0, 2).toUpperCase();
            }

            oModel.setProperty("/selectedProfile", oProfile);
            this._trackRecentlyViewed(oProfile);

            this._resetRatingForm();

            this._setRatingEligibility();
            this._getProfileDialog().then(function(oDialog) { oDialog.open(); }.bind(this));
            this._loadProfileRatings(sProviderId);
        },

        // ── Profile overflow (safety actions) ─────────────────────────────
        /**
         * Replaces formatTrustLabel, which printed "Verified User" for anyone
         * whose internal moderation score passed 40 — a number made of account
         * age, completed bookings, rating and absence of reports. No identity
         * check exists anywhere in the product, so the label claimed something
         * untrue at the exact moment a customer decides who to let into their
         * home. These two formatters state only what the database can prove.
         */
        formatMemberSince: function (vCreatedAt) {
            if (!vCreatedAt) { return ""; }
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var oDate = new Date(vCreatedAt);
            if (isNaN(oDate.getTime())) { return ""; }
            var sWhen = DateFormat.getDateInstance({ pattern: "MMMM yyyy" }).format(oDate);
            return oBundle.getText("profileMemberSince", [sWhen]);
        },

        formatYearsExperience: function (vYears) {
            var iYears = parseInt(vYears, 10);
            if (!iYears || iYears < 1) { return ""; }
            return this.getOwnerComponent().getModel("i18n").getResourceBundle()
                .getText(iYears === 1 ? "yearExperienceOne" : "yearsExperience", [iYears]);
        },

        formatJobsCompleted: function (vCount) {
            var iCount = parseInt(vCount, 10);
            if (!iCount || iCount < 1) { return ""; }
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            return iCount === 1 ? oBundle.getText("profileJobsCompletedOne") : oBundle.getText("profileJobsCompleted", [iCount]);
        },

        formatInitials: function (sName) {
            return PersonName.initials(sName);
        },

        formatBio: function (sBio) {
            return sBio || this.getOwnerComponent().getModel("i18n")
                .getResourceBundle().getText("profileNoBio");
        },

        // ── Focused rating dialog ─────────────────────────────────────────
        onOpenRatingDialog: function () {
            this._getRatingDialog().then(function (d) { d.open(); });
        },

        onCloseRatingDialog: function () {
            if (this._pRatingDialog) {
                this._getRatingDialog().then(function (d) { d.close(); });
            }
        },

        _getRatingDialog: function () {
            if (!this._pRatingDialog) {
                var Fragment = sap.ui.require("sap/ui/core/Fragment");
                this._pRatingDialog = Fragment.load({
                    id:         this.getView().getId(),
                    name:       "helphub.view.fragments.RatingDialog",
                    controller: this
                }).then(function (oDialog) {
                    this.getView().addDependent(oDialog);
                    return oDialog;
                }.bind(this));
            }
            return this._pRatingDialog;
        },

        /**
         * Whether the logged-in user may review the profile currently open.
         * Only after a booking with that helper has actually completed —
         * previously the form appeared on every profile, so anyone could rate
         * anyone they had never met. The server enforces the same rule; this
         * just keeps the form from appearing when it would be rejected.
         */
        _setRatingEligibility: function () {
            var oModel = this.getModel("appData");
            if (!oModel) return;

            var sProfileId = String(oModel.getProperty("/selectedProfile/id") || "");
            var sUserId    = String(oModel.getProperty("/user/id") ||
                                    localStorage.getItem("helpado_user_id") || "");
            var aBookings  = oModel.getProperty("/upcomingBookings") || [];

            var bEligible = !!sProfileId && !!sUserId && sProfileId !== sUserId &&
                aBookings.some(function (b) {
                    return String(b.provider_id) === sProfileId &&
                           String(b.customer_id) === sUserId &&
                           String(b.status).toLowerCase() === "completed";
                });

            oModel.setProperty("/canRateSelectedProfile", bEligible);
        },

        onCloseProfile: function() {
            this._getProfileDialog().then(function(d) { d.close(); }.bind(this));
        },

        // Opens the Help & Info dialog (legal, support, tour, about)
        onOpenSettings: function() {
            this._getSettingsDialog().then(function(oDialog) {
                oDialog.open();
            }.bind(this));
        },

        /** Close first: the dialog would otherwise stay open over the login page. */
        onSignOut: function() {
            this._getSettingsDialog().then(function(oDialog) {
                oDialog.close();
                this.onLogout();
            }.bind(this));
        },

        formatSignedInAs: function(sEmail) {
            return sEmail ? this.getOwnerComponent().getModel("i18n").getResourceBundle().getText("signedInAs", [sEmail]) : "";
        },

        onCloseSettings: function() {
            this._getSettingsDialog().then(function(oDialog) {
                oDialog.close();
            }.bind(this));
        },

        _getSettingsDialog: function() {
            if (!this._pSettingsDialog) {
                var Fragment = sap.ui.require("sap/ui/core/Fragment");
                this._pSettingsDialog = Fragment.load({
                    id:         this.getView().getId(),
                    name:       "helphub.view.fragments.SettingsDialog",
                    controller: this
                }).then(function(oDialog) {
                    this.getView().addDependent(oDialog);
                    return oDialog;
                }.bind(this));
            }
            return this._pSettingsDialog;
        }

    };
});
