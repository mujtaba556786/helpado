sap.ui.define(["sap/ui/Device"], function (Device) {
    "use strict";

    function stops(oItem) {
        var oDom = oItem.getDomRef();
        return Array.from(oDom.querySelectorAll("button, a, [tabindex]")).filter(function (e) {
            return e.tabIndex >= 0 && !e.disabled && e.offsetWidth > 0;
        });
    }

    /**
     * In a sap.m.List the Tab key leaves the list from any entry; buttons inside an entry
     * need F7 first, which hardly anybody knows. With this, Tab goes from a card to its
     * buttons and on to the next card, Shift+Tab the same way back. Arrow keys and Enter
     * stay as they are, and so does Tab at both ends of the list.
     */
    return {
        apply: function (oList) {
            function onTab(oEvent, bForward) {
                if (!Device.system.desktop) { return; }   // no item navigation there
                var aItems = oList.getItems().filter(function (o) { return o.getDomRef(); });
                var i = aItems.findIndex(function (o) { return o.getDomRef().contains(oEvent.target); });
                if (i < 0) { return; }
                // The card itself is the first stop, its buttons follow.
                var aStops = [aItems[i].getDomRef()].concat(stops(aItems[i]));
                var oNext = aStops[aStops.indexOf(oEvent.target) + (bForward ? 1 : -1)];
                if (!oNext && bForward && aItems[i + 1]) { oNext = aItems[i + 1].getDomRef(); }
                if (!oNext && !bForward && aItems[i - 1]) { oNext = stops(aItems[i - 1]).pop() || aItems[i - 1].getDomRef(); }
                if (!oNext) { return; }   // the list moves on by itself
                oEvent.preventDefault();
                oEvent.setMarked();
                oNext.focus();
            }
            // true: before the list handles the key itself
            oList.addDelegate({
                onsaptabnext: function (oEvent) { onTab(oEvent, true); },
                onsaptabprevious: function (oEvent) { onTab(oEvent, false); }
            }, true);
        }
    };
});
