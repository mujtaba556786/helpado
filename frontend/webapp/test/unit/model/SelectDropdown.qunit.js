sap.ui.define(["helphub/model/SelectDropdown", "sap/m/Select", "sap/ui/Device"], function (SelectDropdown, Select, Device) {
    "use strict";

    QUnit.module("model/SelectDropdown — lists open as a dropdown", {
        beforeEach: function () { this.phone = Device.system.phone; },
        afterEach: function () { Device.system.phone = this.phone; }
    });

    QUnit.test("A dropdown on phones and computers, and the device stays what it was", function (assert) {
        SelectDropdown.apply();
        var fnInit = Select.prototype.init;
        SelectDropdown.apply();
        assert.strictEqual(Select.prototype.init, fnInit, "Applying twice wraps once");
        [true, false].forEach(function (bPhone) {
            Device.system.phone = bPhone;
            var oSelect = new Select(), sDevice = bPhone ? "phone" : "computer";
            assert.ok(oSelect.getPicker().isA("sap.m.Popover"), sDevice + ": dropdown, not a dialog");
            assert.strictEqual(Device.system.phone, bPhone, sDevice + ": dialogs still see the real device");
            oSelect.destroy();
        });
    });
});
