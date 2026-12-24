sap.ui.define([
    "sap/m/Dialog",
    "sap/m/Popover",
    "sap/m/Button",
    "sap/m/Text",
    "sap/m/VBox",
    "sap/m/HBox",
    "sap/ui/core/HTML"
], function (Dialog, Popover, Button, Text, VBox, HBox, HTML) {
    "use strict";

    /**
     * The app's small menus and its "are you sure?" questions.
     *
     *   _openMenu(oAnchor, { id, actions: [{ id, text, icon, danger, press }] })
     *   _confirmSheet({ id, title, text, confirmText, cancelText, onConfirm })
     *
     * A menu opens at the control that was pressed, on every screen size. It used
     * to be a sheet at the bottom edge, which on a wide window put a single row far
     * away from the button and dimmed the whole screen for it.
     *
     * A question is a sap.m.Dialog with the class hhSheet: at the bottom edge on a
     * phone, a box in the middle of the screen on anything wider (style.css).
     *
     * Both are created on open and destroyed on close: nothing to keep in sync,
     * nothing to leak. Only the destructive row or button is red.
     */
    return {

        _openMenu: function (oAnchor, oOpts) {
            // Pressing the same button again closes its menu.
            if (this._oMenu) {
                var bSame = this._oMenuAnchor === oAnchor;
                this._oMenu.close();
                if (bSame) { return null; }
            }
            var that = this, fnChosen = null, oMenu;
            var aRows = oOpts.actions.map(function (oAct) {
                var oBtn = new Button({
                    text: oAct.text,
                    icon: oAct.icon,
                    type: "Transparent",
                    width: "100%",
                    press: function () { fnChosen = oAct.press; oMenu.close(); }
                }).addStyleClass("hhMenuRow");
                if (oAct.danger) { oBtn.addStyleClass("hhMenuDanger"); }
                oBtn.data("menu", oAct.id);
                return oBtn;
            });
            // A menu must not stay behind when the thing it belongs to scrolls away.
            // UI5 sees to that on a page, but not inside a dialog on a phone.
            var fnScrolled = function (oEvent) {
                var oDom = oMenu.getDomRef();
                if (!oDom || !oDom.contains(oEvent.target)) { oMenu.close(); }
            };
            oMenu = new Popover({
                showHeader: false,
                showArrow: true,   // hidden in style.css; with it UI5 keeps a margin to the screen edge
                placement: "VerticalPreferredBottom",
                horizontalScrolling: false,
                content: aRows,
                afterOpen: function () { document.addEventListener("scroll", fnScrolled, true); },
                afterClose: function () {
                    document.removeEventListener("scroll", fnScrolled, true);
                    if (that._oMenu === oMenu) { that._oMenu = that._oMenuAnchor = null; }
                    if (!oAnchor.bIsDestroyed) { oAnchor.removeStyleClass("hhMenuOpen"); }
                    oMenu.destroy();
                    // Only now: closing gives the focus back to the anchor, which would
                    // take it away from whatever the action opens.
                    if (fnChosen) { fnChosen(); }
                }
            }).addStyleClass("hhMenu");
            oMenu.data("menu", oOpts.id);
            this._oMenu = oMenu;
            this._oMenuAnchor = oAnchor;
            oAnchor.addStyleClass("hhMenuOpen");
            this.getView().addDependent(oMenu);
            oMenu.openBy(oAnchor);
            return oMenu;
        },

        _confirmSheet: function (oOpts) {
            var oDialog;
            var oTitle = new Text({ text: oOpts.title }).addStyleClass("hhSheetTitle");
            var oConfirm = new Button({
                text: oOpts.confirmText,
                type: "Transparent",
                press: function () {
                    oDialog.close();
                    if (oOpts.onConfirm) { oOpts.onConfirm(); }
                }
            }).addStyleClass("hhSheetConfirmBtn");
            var oCancel = new Button({
                text: oOpts.cancelText,
                type: "Transparent",
                press: function () { oDialog.close(); if (oOpts.onCancel) { oOpts.onCancel(); } }
            }).addStyleClass("hhSheetCancelBtn");

            oDialog = new Dialog({
                showHeader: false,
                ariaLabelledBy: oTitle,
                horizontalScrolling: false,
                verticalScrolling: false,
                content: [
                    new HTML({ content: "<div class='hhSheetHandle'></div>" }),
                    new VBox({
                        items: [
                            oTitle,
                            new Text({ text: oOpts.text }).addStyleClass("hhSheetText"),
                            new HBox({ justifyContent: "End", items: [oCancel, oConfirm] }).addStyleClass("hhSheetButtons")
                        ]
                    }).addStyleClass("hhSheetBody")
                ],
                afterClose: function () { oDialog.destroy(); }
            }).addStyleClass("hhSheet hhSheetConfirm sapUiNoContentPadding");
            if (oOpts.id) { oDialog.data("sheet", oOpts.id); }
            this.getView().addDependent(oDialog);
            oDialog.open();
            return oDialog;
        }
    };
});
