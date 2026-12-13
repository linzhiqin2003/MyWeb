from django.urls import path

from .conversation import ClarifyView, FollowupView
from .views import CommitReadingView, DailyOracleView, DivinationView, IntakeView

urlpatterns = [
    path("intake/", IntakeView.as_view(), name="tarot-intake"),
    path("divine-stream/", DivinationView.as_view(streaming=True), name="tarot-stream"),
    path("followup/", FollowupView.as_view(), name="tarot-followup"),
    path("clarify/", ClarifyView.as_view(), name="tarot-clarify"),
    path("divine/", DivinationView.as_view(), name="divine"),
    path("commit/", CommitReadingView.as_view(), name="tarot-commit"),
    path("daily/", DailyOracleView.as_view(), name="tarot-daily"),
]
