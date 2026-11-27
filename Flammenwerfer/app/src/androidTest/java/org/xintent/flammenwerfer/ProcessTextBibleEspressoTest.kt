package org.xintent.flammenwerfer

import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.action.ViewActions.click
import androidx.test.espresso.action.ViewActions.longClick
import androidx.test.espresso.action.ViewActions.replaceText
import androidx.test.espresso.assertion.ViewAssertions.matches
import androidx.test.espresso.matcher.RootMatchers.isPlatformPopup
import androidx.test.espresso.matcher.ViewMatchers.isDisplayed
import androidx.test.espresso.matcher.ViewMatchers.withContentDescription
import androidx.test.espresso.matcher.ViewMatchers.withId
import androidx.test.espresso.matcher.ViewMatchers.withText
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.hamcrest.CoreMatchers.allOf
import org.hamcrest.CoreMatchers.containsString
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.xintent.flammenwerfer.config.XIntentPreferences

@RunWith(AndroidJUnit4::class)
class ProcessTextBibleEspressoTest {

    private var scenario: ActivityScenario<MainActivity>? = null

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val args = InstrumentationRegistry.getArguments()
        val serverUrl = args.getString("serverUrl")?.takeIf { it.isNotBlank() } ?: "http://127.0.0.1:12358"
        val hostname = args.getString("hostname")?.takeIf { it.isNotBlank() } ?: "user-phone"

        XIntentPreferences.setServerUrl(context, serverUrl)
        XIntentPreferences.setHostname(context, hostname)
        XIntentPreferences.setTargetApp(context, 2, "cool-bible")

        scenario = ActivityScenario.launch(MainActivity::class.java)
    }

    @After
    fun tearDown() {
        scenario?.close()
    }

    @Test
    fun longTapProcessTextAction2PullsMt2820IntoTextbox() {
        val expectedVerse =
            "Teaching them to observe all things whatsoever I have commanded you: and, lo, I am with you alway, even unto the end of the world. Amen."

        // 1. Put "[Mt 28:20]" into the Flammenwerfer textbox
        onView(withId(android.R.id.edit))
            .check(matches(isDisplayed()))
            .perform(replaceText("Great Commission: [Mt 28:20]"))

        // 2. Long-tap the textbox to trigger Android's floating PROCESS_TEXT selection toolbar
        onView(withId(android.R.id.edit))
            .perform(longClick())

        Thread.sleep(400)

        // 3. Click "XIntent Action 2" directly in the floating popup toolbar, or via "More options" overflow if needed
        var clickedAction2 = false
        try {
            onView(allOf(withText("XIntent Action 2"), isDisplayed()))
                .inRoot(isPlatformPopup())
                .perform(click())
            clickedAction2 = true
        } catch (_: Throwable) {
            try {
                onView(allOf(withContentDescription(containsString("More")), isDisplayed()))
                    .inRoot(isPlatformPopup())
                    .perform(click())
                Thread.sleep(300)
                onView(allOf(withText("XIntent Action 2"), isDisplayed()))
                    .inRoot(isPlatformPopup())
                    .perform(click())
                clickedAction2 = true
            } catch (_: Throwable) {}
        }

        assertTrue("Expected 'XIntent Action 2' to be clickable in the long-tap floating PROCESS_TEXT popup", clickedAction2)

        // 4. Wait for ProcessTextActivity (Action 2 -> cool-bible) to finish and replace [Mt 28:20] in the textbox
        var replaced = false
        val startMs = System.currentTimeMillis()
        while (System.currentTimeMillis() - startMs < 15000) {
            val currentText = MainActivity.instance?.processTextEditBox?.text?.toString().orEmpty()
            if (currentText.contains(expectedVerse)) {
                replaced = true
                break
            }
            Thread.sleep(200)
        }

        assertTrue(
            "Expected textbox in Flammenwerfer to receive Matthew 28:20 from cool-bible, got: '${MainActivity.instance?.processTextEditBox?.text}'",
            replaced,
        )

        // 5. Verify with Espresso that the textbox now displays the pulled [Mt 28:20] verse in place of [Mt 28:20]
        onView(withId(android.R.id.edit))
            .check(matches(withText(containsString("Great Commission: 20"))))
            .check(matches(withText(containsString(expectedVerse))))
    }
}
