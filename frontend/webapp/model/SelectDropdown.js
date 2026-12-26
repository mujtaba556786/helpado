sap.ui.define(["sap/m/Select", "sap/ui/Device"], function (Select, Device) {
    "use strict";

    var bApplied = false;

    /**
     * sap.m.Select opens its list in a full-screen dialog on phones, and Component.js
     * counts every window up to 820px as a phone. Our lists are short, so they open as a
     * dropdown under the field on every device. UI5 has no property for this: the choice
     * is made once, from Device.system.phone, while the control starts up.
     */
    return {
        apply: function () {
            if (bApplied) { return; }   // init() runs for every component instance
            bApplied = true;
            var fnInit = Select.prototype.init;
            Select.prototype.init = function () {
                var bPhone = Device.system.phone;
                Device.system.phone = false;
                try {
                    fnInit.apply(this, arguments);
                } finally {
                    Device.system.phone = bPhone;
                }
            };
        }
    };
});
