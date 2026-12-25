/**
 * ChatMessages.js — joins the list from the server with messages just sent.
 *
 * A sent message shows at once, before the server has it. The refresh every eight
 * seconds may have been answered just before it was stored; taking that answer as
 * it is made the message vanish until the next refresh. A sent message carries
 * `sending` until a list from the server contains it.
 */
sap.ui.define([], function () {
    "use strict";

    return {
        /**
         * @param {object[]} aShown the messages on the screen
         * @param {object[]} aServer the answer of the server
         * @returns {object[]} the answer, followed by sent messages it does not know yet
         */
        merge: function (aShown, aServer) {
            var mKnown = {}, mTaken = {};
            aShown.forEach(function (m) { if (m.id && !m.sending) { mKnown[m.id] = true; } });
            return aServer.concat(aShown.filter(function (o) {
                if (!o.sending) { return false; }
                // Its id is known once the send request is answered. Until then a new
                // message from the same person with the same text is this one.
                var oSame = aServer.filter(function (m) {
                    return o.id ? m.id === o.id
                        : !mKnown[m.id] && !mTaken[m.id] && m.sender_id === o.sender_id && m.content === o.content;
                })[0];
                if (oSame) { mTaken[oSame.id] = true; }
                return !oSame;
            }));
        }
    };
});
