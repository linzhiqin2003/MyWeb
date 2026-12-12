from django.urls import path
from .views import CommitReadingView, DailyOracleView, DivinationView

urlpatterns = [
    path("divine/", DivinationView.as_view(), name="divine"),
    path("commit/", CommitReadingView.as_view(), name="tarot-commit"),
    path("daily/", DailyOracleView.as_view(), name="tarot-daily"),
]
