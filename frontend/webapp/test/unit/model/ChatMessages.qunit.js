/** The refresh of a chat must neither drop nor double a message just sent. */
sap.ui.define(["helphub/model/ChatMessages"], function (ChatMessages) {
    "use strict";

    QUnit.module("ChatMessages.merge");

    var old = { id: "1", sender_id: "me", content: "Hi" };
    function sent(sId) { return { id: sId, sender_id: "me", content: "Hi", sending: true }; }
    function check(assert, aShown, aServer, aIds, sText) {
        assert.deepEqual(ChatMessages.merge(aShown, aServer).map(function (m) { return m.id + (m.sending ? "*" : ""); }), aIds, sText);
    }

    QUnit.test("a sent message stays until the server lists it", function (assert) {
        check(assert, [old, sent("2")], [old], ["1", "2*"], "an answer from before it was stored");
        check(assert, [old, sent("2")], [old, { id: "2", sender_id: "me", content: "Hi" }], ["1", "2"], "listed: once");
        check(assert, [old, sent("2")], [{ id: "3", sender_id: "you", content: "Hi" }], ["3", "2*"], "a new message of the other person");
    });

    QUnit.test("while its id is not known yet, it is recognised by sender and text", function (assert) {
        var n2 = { id: "2", sender_id: "me", content: "Hi" }, n3 = { id: "3", sender_id: "me", content: "Hi" };
        check(assert, [old, sent()], [old, n2], ["1", "2"], "stored before the send request was answered");
        check(assert, [old, sent()], [old], ["1", "undefined*"], "an older message with the same text is another one");
        check(assert, [old, sent(), sent()], [old, n2], ["1", "2", "undefined*"], "the same text twice: only one is stored");
        check(assert, [old, sent(), sent()], [old, n2, n3], ["1", "2", "3"], "both stored");
        check(assert, [sent()], [{ id: "9", sender_id: "you", content: "Hi" }], ["9", "undefined*"], "the same text from the other person");
    });

    QUnit.test("messages from the server are taken as they are", function (assert) {
        check(assert, [old, { id: "5", sender_id: "you", content: "x" }], [old], ["1"], "one the server no longer lists goes");
        check(assert, [], [old], ["1"], "first answer");
    });
});
